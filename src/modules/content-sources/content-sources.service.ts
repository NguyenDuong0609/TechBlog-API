import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
	OnModuleInit,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Queue } from 'bullmq';
import { DataSource, Repository } from 'typeorm';
import { PostsService } from '@modules/posts/services/posts.service';
import { Post } from '@modules/posts/entities/post.entity';
import { ImportVibloArticleDto } from './dto/import-viblo-article.dto';
import { CreateContentSourceDto } from './dto/create-content-source.dto';
import { UpdateContentSourceDto } from './dto/update-content-source.dto';
import { SearchVibloArticlesDto } from './dto/search-viblo-articles.dto';
import { ListExternalArticlesDto } from './dto/list-external-articles.dto';
import { ContentSource } from './entities/content-source.entity';
import { ExternalArticle } from './entities/external-article.entity';
import {
	ContentSourceProvider,
	ExternalArticleStatus,
	ExternalArticlePreview,
} from './content-source.types';
import {
	CONTENT_SOURCE_QUEUE,
	CONTENT_SOURCE_SCHEDULER_PREFIX,
	REFRESH_CONTENT_SOURCE_JOB,
} from './content-sources.constants';
import { isValidCronExpression } from './utils/cron-expression.util';
import { ContentSourceAdapterRegistry } from './content-source-adapter.registry';
import { CreatePostDto } from '../posts/dto/create-post.dto';
import { sanitizePlainText, sanitizeTipTapDoc } from '@common/utils';

@Injectable()
export class ContentSourcesService implements OnModuleInit {
	constructor(
		@InjectRepository(ContentSource)
		private readonly sourceRepository: Repository<ContentSource>,
		@InjectRepository(ExternalArticle)
		private readonly articleRepository: Repository<ExternalArticle>,
		@InjectQueue(CONTENT_SOURCE_QUEUE)
		private readonly queue: Queue,
		private readonly adapterRegistry: ContentSourceAdapterRegistry,
		private readonly dataSource: DataSource,
		private readonly postsService: PostsService,
	) {}

	async onModuleInit(): Promise<void> {
		const sources = await this.sourceRepository.find({
			where: { enabled: true },
		});
		for (const source of sources) {
			if (source.cronPattern) {
				await this.syncScheduler(source);
			}
		}
	}

	async listSources(): Promise<ContentSource[]> {
		return this.sourceRepository.find({ order: { name: 'ASC' } });
	}

	async createSource(dto: CreateContentSourceDto): Promise<ContentSource> {
		this.assertCronPattern(dto.cronPattern);
		const source = await this.sourceRepository.save(
			this.sourceRepository.create({
				name: dto.name.trim(),
				provider: dto.provider,
				enabled: dto.enabled ?? true,
				cronPattern: dto.cronPattern || null,
				filters: dto.filters ?? {},
			}),
		);
		await this.syncScheduler(source);
		return source;
	}

	async updateSource(
		id: string,
		dto: UpdateContentSourceDto,
	): Promise<ContentSource> {
		const source = await this.findSource(id);
		if (dto.cronPattern !== undefined) {
			this.assertCronPattern(dto.cronPattern);
			source.cronPattern = dto.cronPattern || null;
		}
		if (dto.name !== undefined) source.name = dto.name.trim();
		if (dto.enabled !== undefined) source.enabled = dto.enabled;
		if (dto.filters !== undefined) source.filters = dto.filters;

		const saved = await this.sourceRepository.save(source);
		await this.syncScheduler(saved);
		return saved;
	}

	async deleteSource(id: string): Promise<void> {
		const source = await this.findSource(id);
		await this.queue.removeJobScheduler(this.getSchedulerId(source.id));
		await this.sourceRepository.remove(source);
	}

	async searchViblo(
		query: SearchVibloArticlesDto,
	): Promise<{ items: ExternalArticlePreview[]; total: number }> {
		return this.adapterRegistry
			.get(ContentSourceProvider.VIBLO)
			.searchArticles(query);
	}

	async importSelectedVibloArticle(
		dto: ImportVibloArticleDto,
	): Promise<ExternalArticle> {
		const details = await this.adapterRegistry
			.get(ContentSourceProvider.VIBLO)
			.fetchArticle(dto.externalId, dto.articleUrl);
		return this.dataSource.transaction(async (manager) => {
			const articleRepository = manager.getRepository(ExternalArticle);
			await articleRepository.upsert(
				{
					provider: ContentSourceProvider.VIBLO,
					externalId: details.externalId,
					articleUrl: details.articleUrl,
					title: details.title,
					...(details.authorName ? { authorName: details.authorName } : {}),
					...(details.description ? { description: details.description } : {}),
					...(details.publishedAt ? { publishedAt: details.publishedAt } : {}),
					...(details.tags.length ? { tags: details.tags } : {}),
					...(details.coverImage ? { coverImage: details.coverImage } : {}),
					content: details.content,
				},
				{ conflictPaths: ['provider', 'externalId'] },
			);

			const article = await articleRepository.findOne({
				where: {
					provider: ContentSourceProvider.VIBLO,
					externalId: details.externalId,
				},
				lock: { mode: 'pessimistic_write' },
			});
			if (!article) {
				throw new NotFoundException('Imported article was not saved');
			}
			if (article.status === ExternalArticleStatus.DRAFT_CREATED) {
				throw new ConflictException(
					'This external article has already been converted to a draft',
				);
			}
			article.status = ExternalArticleStatus.IMPORTED;
			article.importedAt = new Date();
			return articleRepository.save(article);
		});
	}

	async listArticles(
		query: ListExternalArticlesDto,
		sourceId?: string,
	): Promise<{ items: Partial<ExternalArticle>[]; total: number }> {
		if (sourceId) await this.findSource(sourceId);
		const articleQuery = this.articleRepository
			.createQueryBuilder('article')
			.select([
				'article.id',
				'article.provider',
				'article.externalId',
				'article.sourceId',
				'article.articleUrl',
				'article.title',
				'article.authorName',
				'article.description',
				'article.publishedAt',
				'article.tags',
				'article.coverImage',
				'article.status',
				'article.importedAt',
				'article.postId',
				'article.created_at',
				'article.updated_at',
			])
			.orderBy('article.publishedAt', 'DESC', 'NULLS LAST')
			.addOrderBy('article.created_at', 'DESC')
			.skip(query.offset)
			.take(query.limit);
		if (sourceId) {
			articleQuery.andWhere('article.sourceId = :sourceId', { sourceId });
		}
		if (query.status) {
			articleQuery.andWhere('article.status = :status', {
				status: query.status,
			});
		}

		const [items, total] = await articleQuery.getManyAndCount();

		return { items, total };
	}

	async getArticle(id: string): Promise<ExternalArticle> {
		const article = await this.articleRepository.findOneBy({ id });
		if (!article)
			throw new NotFoundException(`External article #${id} not found`);
		return article;
	}

	async createDraftFromArticle(id: string, authorId: string): Promise<Post> {
		return this.dataSource.transaction(async (manager) => {
			const articleRepository = manager.getRepository(ExternalArticle);
			const article = await articleRepository.findOne({
				where: { id },
				lock: { mode: 'pessimistic_write' },
			});
			if (!article) {
				throw new NotFoundException(`External article #${id} not found`);
			}
			if (article.status === ExternalArticleStatus.DRAFT_CREATED) {
				throw new ConflictException(
					'This external article has already been converted to a draft',
				);
			}
			if (
				!article.content ||
				article.status !== ExternalArticleStatus.IMPORTED
			) {
				throw new BadRequestException(
					'Confirm and import the article before creating a draft',
				);
			}

			const title = sanitizePlainText(article.title);
			if (title.length < 5 || title.length > 255) {
				throw new BadRequestException(
					'Imported article title must be between 5 and 255 characters to create a draft',
				);
			}

			const importedContent = article.content as CreatePostDto['content'];
			const sourceParagraph = {
				type: 'paragraph',
				content: [
					{ type: 'text', text: 'Nguồn: ' },
					{
						type: 'text',
						text: article.articleUrl,
						marks: [
							{
								type: 'link',
								attrs: {
									href: article.articleUrl,
									target: '_blank',
									rel: 'noopener noreferrer',
								},
							},
						],
					},
				],
			};
			const content = sanitizeTipTapDoc({
				...importedContent,
				content: [...(importedContent.content || []), sourceParagraph],
			});

			const post = await this.postsService.createInTransaction(
				{
					title,
					excerpt: article.description ?? undefined,
					content,
					coverImage: article.coverImage ?? undefined,
					tagNames: article.tags,
				},
				authorId,
				manager,
			);

			article.status = ExternalArticleStatus.DRAFT_CREATED;
			article.postId = post.id;
			await articleRepository.save(article);
			return post;
		});
	}

	async enqueueRefresh(id: string): Promise<string> {
		const source = await this.findSource(id);
		if (!source.enabled) {
			throw new BadRequestException('Disabled sources cannot be refreshed');
		}

		const job = await this.queue.add(
			REFRESH_CONTENT_SOURCE_JOB,
			{ sourceId: source.id },
			{
				attempts: 3,
				backoff: { type: 'exponential', delay: 30_000 },
				removeOnComplete: 100,
				removeOnFail: 100,
			},
		);
		return job.id;
	}

	async getRefreshJobStatus(jobId: string) {
		const job = await this.queue.getJob(jobId);
		if (!job)
			throw new NotFoundException(`Content source job #${jobId} not found`);
		return {
			id: job.id,
			name: job.name,
			state: await job.getState(),
			progress: job.progress,
			attemptsMade: job.attemptsMade,
			failedReason: job.failedReason,
			returnvalue: job.returnvalue,
		};
	}

	async refreshSource(sourceId: string): Promise<number> {
		const source = await this.sourceRepository.findOneBy({ id: sourceId });
		if (!source || !source.enabled) return 0;

		try {
			const result = await this.adapterRegistry
				.get(source.provider)
				.searchArticles({
					...source.filters,
					offset: 0,
					limit: 40,
				});
			const rows = result.items.map((article) => ({
				provider: source.provider,
				externalId: article.externalId,
				sourceId: source.id,
				articleUrl: article.articleUrl,
				title: article.title,
				...(article.authorName ? { authorName: article.authorName } : {}),
				...(article.description ? { description: article.description } : {}),
				...(article.publishedAt ? { publishedAt: article.publishedAt } : {}),
				...(article.tags.length ? { tags: article.tags } : {}),
			}));
			if (rows.length) {
				await this.articleRepository.upsert(rows, {
					conflictPaths: ['provider', 'externalId'],
				});
			}

			source.lastRunAt = new Date();
			source.lastError = null;
			await this.sourceRepository.save(source);
			return rows.length;
		} catch (error) {
			source.lastRunAt = new Date();
			source.lastError =
				error instanceof Error ? error.message.slice(0, 2000) : String(error);
			await this.sourceRepository.save(source);
			throw error;
		}
	}

	private async findSource(id: string): Promise<ContentSource> {
		const source = await this.sourceRepository.findOneBy({ id });
		if (!source) throw new NotFoundException(`Content source #${id} not found`);
		return source;
	}

	private async syncScheduler(source: ContentSource): Promise<void> {
		const schedulerId = this.getSchedulerId(source.id);
		if (!source.enabled || !source.cronPattern) {
			await this.queue.removeJobScheduler(schedulerId);
			return;
		}

		this.assertCronPattern(source.cronPattern);
		try {
			await this.queue.upsertJobScheduler(
				schedulerId,
				{ pattern: source.cronPattern },
				{
					name: REFRESH_CONTENT_SOURCE_JOB,
					data: { sourceId: source.id },
					opts: {
						attempts: 3,
						backoff: { type: 'exponential', delay: 30_000 },
						removeOnComplete: 100,
						removeOnFail: 100,
					},
				},
			);
		} catch (error) {
			source.lastError =
				error instanceof Error ? error.message.slice(0, 2000) : String(error);
			await this.sourceRepository.save(source);
			throw error;
		}
	}

	private assertCronPattern(pattern?: string | null): void {
		if (pattern && !isValidCronExpression(pattern)) {
			throw new BadRequestException(
				'cronPattern must be a valid five-field numeric cron expression',
			);
		}
	}

	private getSchedulerId(sourceId: string): string {
		return `${CONTENT_SOURCE_SCHEDULER_PREFIX}${sourceId}`;
	}
}
