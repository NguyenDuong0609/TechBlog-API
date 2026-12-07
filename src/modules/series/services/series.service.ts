import {
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
	Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository } from 'typeorm';
import { Series } from '../entities/series.entity';
import { SeriesPost } from '../entities/series-post.entity';
import { Post } from '../../posts/entities/post.entity';
import { CreateSeriesDto } from '../dto/create-series.dto';
import { UpdateSeriesDto } from '../dto/update-series.dto';
import { generateUniqueSlug } from '@common/utils';
import { USER_ROLE } from '@modules/user-roles/entities/user-role.entity';
import { AppCacheService } from '@modules/shared/base/cache/app-cache.service';
import { AppCacheKeyBuilder } from '@modules/shared/base/cache/app-cache-key.builder';

const SERIES_CACHE_NAMESPACE = 'series';
const SERIES_CACHE_TTL_MS = 60_000;

@Injectable()
export class SeriesService {
	constructor(
		@InjectRepository(Series)
		private readonly seriesRepo: Repository<Series>,
		@InjectRepository(SeriesPost)
		private readonly seriesPostRepo: Repository<SeriesPost>,
		@InjectRepository(Post)
		private readonly postRepo: Repository<Post>,
		@Optional() private readonly cache?: AppCacheService,
	) {}

	async create(dto: CreateSeriesDto, authorId: string): Promise<Series> {
		const slug = dto.slug
			? await this.ensureUniqueSlug(dto.slug)
			: await this.generateSlug(dto.title);

		const series = this.seriesRepo.create({
			...dto,
			slug,
			authorId,
			postCount: 0,
		});

		const saved = await this.seriesRepo.save(series);
		await this.invalidateCache();
		return saved;
	}

	async update(
		id: string,
		dto: UpdateSeriesDto,
		currentUser: { id: string; role?: any },
	): Promise<Series> {
		const series = await this.seriesRepo.findOneBy({ id });
		if (!series) {
			throw new NotFoundException(`Series #${id} not found`);
		}

		this.assertOwnershipOrAdmin(series, currentUser);

		let slug = series.slug;
		if (dto.slug && dto.slug !== series.slug) {
			slug = await this.ensureUniqueSlug(dto.slug, id);
		} else if (dto.title && dto.title !== series.title && !dto.slug) {
			slug = await this.generateSlug(dto.title, id);
		}

		Object.assign(series, { ...dto, slug });
		const saved = await this.seriesRepo.save(series);
		await this.invalidateCache();
		return saved;
	}

	async remove(
		id: string,
		currentUser: { id: string; role?: any },
	): Promise<void> {
		const series = await this.seriesRepo.findOneBy({ id });
		if (!series) {
			throw new NotFoundException(`Series #${id} not found`);
		}

		this.assertOwnershipOrAdmin(series, currentUser);
		await this.seriesRepo.softRemove(series);
		await this.invalidateCache();
	}

	async findMySeries(authorId: string): Promise<Series[]> {
		return this.seriesRepo.find({
			where: { authorId },
			order: { created_at: 'DESC' },
		});
	}

	async findAll(options?: {
		skip?: number;
		take?: number;
	}): Promise<[Series[], number]> {
		const load = () =>
			this.seriesRepo.findAndCount({
				skip: options?.skip ?? 0,
				take: options?.take ?? 10,
				order: { created_at: 'DESC' },
				relations: ['author'],
			});

		if (!this.cache) {
			return load();
		}

		const [items, total] = await this.cache.getOrSet(
			SERIES_CACHE_NAMESPACE,
			AppCacheKeyBuilder.build({
				route: '/series',
				params: { skip: options?.skip ?? 0, take: options?.take ?? 10 },
			}),
			SERIES_CACHE_TTL_MS,
			load,
		);
		return [items as Series[], total as number];
	}

	async findBySlug(slug: string) {
		const load = async () => {
			const series = await this.seriesRepo
				.createQueryBuilder('series')
				.leftJoinAndSelect('series.author', 'author')
				.leftJoinAndSelect('series.seriesPosts', 'seriesPost')
				.leftJoinAndSelect('seriesPost.post', 'post')
				.where('series.slug = :slug', { slug })
				.orderBy('seriesPost.order', 'ASC')
				.getOne();

			if (!series) {
				throw new NotFoundException(`Series with slug "${slug}" not found`);
			}
			return series;
		};

		const series = this.cache
			? ((await this.cache.getOrSet(
					SERIES_CACHE_NAMESPACE,
					AppCacheKeyBuilder.build({
						route: '/series/:slug',
						params: { slug },
					}),
					SERIES_CACHE_TTL_MS,
					load,
				)) as Series)
			: await load();

		const posts = (series.seriesPosts || [])
			.map((sp) => ({
				id: sp.post?.id,
				title: sp.post?.title,
				slug: sp.post?.slug,
				excerpt: sp.post?.excerpt,
				coverImage: sp.post?.coverImage,
				readingTime: sp.post?.readingTime,
				order: sp.order,
				publishedAt: sp.post?.publishedAt,
			}))
			.filter((p) => Boolean(p.id));

		return {
			id: series.id,
			title: series.title,
			slug: series.slug,
			description: series.description,
			coverImage: series.coverImage,
			postCount: posts.length,
			author: {
				id: series.author?.id,
				fullName: series.author?.fullName,
				avatarUrl: series.author?.avatarUrl,
			},
			posts,
		};
	}

	async getSeriesPostProgress(seriesSlug: string, postSlug: string) {
		const seriesData = await this.findBySlug(seriesSlug);
		const posts = seriesData.posts;
		const currentIndex = posts.findIndex((p) => p.slug === postSlug);

		if (currentIndex === -1) {
			throw new NotFoundException(
				`Post "${postSlug}" does not belong to series "${seriesSlug}"`,
			);
		}

		const currentPost = posts[currentIndex];
		const prevPost = currentIndex > 0 ? posts[currentIndex - 1] : null;
		const nextPost =
			currentIndex < posts.length - 1 ? posts[currentIndex + 1] : null;

		return {
			series: {
				id: seriesData.id,
				title: seriesData.title,
				slug: seriesData.slug,
			},
			currentOrder: currentIndex + 1,
			totalPosts: posts.length,
			currentPost,
			prevPost: prevPost
				? { title: prevPost.title, slug: prevPost.slug }
				: null,
			nextPost: nextPost
				? { title: nextPost.title, slug: nextPost.slug }
				: null,
			posts,
		};
	}

	async addPostToSeries(
		seriesId: string,
		postId: string,
		order?: number,
		currentUser?: { id: string; role?: any },
	): Promise<SeriesPost> {
		const series = await this.seriesRepo.findOneBy({ id: seriesId });
		if (!series) {
			throw new NotFoundException(`Series #${seriesId} not found`);
		}
		if (currentUser) {
			this.assertOwnershipOrAdmin(series, currentUser);
		}

		const post = await this.postRepo.findOneBy({ id: postId });
		if (!post) {
			throw new NotFoundException(`Post #${postId} not found`);
		}

		let targetOrder = order;
		if (targetOrder === undefined || targetOrder === null) {
			const maxOrder = await this.seriesPostRepo
				.createQueryBuilder('sp')
				.where('sp.seriesId = :seriesId', { seriesId })
				.select('MAX(sp.order)', 'max')
				.getRawOne();
			targetOrder = (maxOrder?.max ?? 0) + 1;
		}

		let sp = await this.seriesPostRepo.findOneBy({ seriesId, postId });
		if (sp) {
			sp.order = targetOrder;
		} else {
			sp = this.seriesPostRepo.create({
				seriesId,
				postId,
				order: targetOrder,
			});
			await this.seriesRepo.increment({ id: seriesId }, 'postCount', 1);
		}

		const saved = await this.seriesPostRepo.save(sp);
		await this.invalidateCache();
		return saved;
	}

	async removePostFromSeries(
		seriesId: string,
		postId: string,
		currentUser?: { id: string; role?: any },
	): Promise<void> {
		const series = await this.seriesRepo.findOneBy({ id: seriesId });
		if (!series) {
			throw new NotFoundException(`Series #${seriesId} not found`);
		}
		if (currentUser) {
			this.assertOwnershipOrAdmin(series, currentUser);
		}

		const sp = await this.seriesPostRepo.findOneBy({ seriesId, postId });
		if (sp) {
			await this.seriesPostRepo.remove(sp);
			await this.seriesRepo
				.createQueryBuilder()
				.update(Series)
				.set({
					postCount: () => 'GREATEST(0, "postCount" - 1)',
				})
				.where('id = :id', { id: seriesId })
				.execute();
			await this.invalidateCache();
		}
	}

	async reorderPosts(
		seriesId: string,
		orderedPostIds: string[],
		currentUser?: { id: string; role?: any },
	): Promise<void> {
		const series = await this.seriesRepo.findOneBy({ id: seriesId });
		if (!series) {
			throw new NotFoundException(`Series #${seriesId} not found`);
		}
		if (currentUser) {
			this.assertOwnershipOrAdmin(series, currentUser);
		}

		for (let i = 0; i < orderedPostIds.length; i += 1) {
			const postId = orderedPostIds[i];
			await this.seriesPostRepo.update({ seriesId, postId }, { order: i + 1 });
		}
		await this.invalidateCache();
	}

	private async invalidateCache(): Promise<void> {
		await this.cache?.invalidate(SERIES_CACHE_NAMESPACE);
	}

	private assertOwnershipOrAdmin(
		series: Series,
		user: { id: string; role?: any },
	): void {
		const roleName =
			typeof user.role === 'object' ? user.role?.name : user.role;
		if (series.authorId !== user.id && roleName !== USER_ROLE.ADMIN) {
			throw new ForbiddenException('You can only manage your own series');
		}
	}

	private async generateSlug(
		title: string,
		excludeId?: string,
	): Promise<string> {
		return generateUniqueSlug(title, async (s) => {
			const count = await this.seriesRepo.count({
				where: {
					slug: s,
					...(excludeId ? { id: Not(excludeId) } : {}),
				},
			});
			return count > 0;
		});
	}

	private async ensureUniqueSlug(
		slug: string,
		excludeId?: string,
	): Promise<string> {
		const count = await this.seriesRepo.count({
			where: {
				slug,
				...(excludeId ? { id: Not(excludeId) } : {}),
			},
		});
		if (count > 0) {
			throw new ConflictException(`Series slug "${slug}" already exists`);
		}
		return slug;
	}
}
