import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Inject,
	Injectable,
	NotFoundException,
	Optional,
	UnauthorizedException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { EntityManager, In, LessThanOrEqual, Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { BaseServiceAbstract } from 'src/services/base/base.abstract.service';
import { Post } from '../entities/post.entity';
import {
	PostModerationAction,
	PostModerationLog,
} from '../entities/post-moderation-log.entity';
import { PostRevision } from '../entities/post-revision.entity';
import { PostsRepositoryInterface } from '../interfaces/posts.interface';
import { CreatePostDto } from '../dto/create-post.dto';
import { UpdatePostDto } from '../dto/update-post.dto';
import { QueryPostDto } from '../dto/query-post.dto';
import { SearchPostDto } from '../dto/search-post.dto';
import { Category } from '../../categories/entities/category.entity';
import { Tag } from '../../tags/entities/tag.entity';
import { User } from '../../users/entities/user.entity';
import { USER_ROLE } from '@modules/user-roles/entities/user-role.entity';
import { AppCacheService } from '@modules/shared/base/cache/app-cache.service';
import { AppCacheKeyBuilder } from '@modules/shared/base/cache/app-cache-key.builder';
import {
	calculateReadingTime,
	generateUniqueSlug,
	sanitizePlainText,
	sanitizeTipTapDoc,
} from '@common/utils';
import { PostLevel, PostStatus, NotificationType } from '@common/enums';
import { FindAllResponse } from 'src/types/common.type';
import { TagsService } from '../../tags/services/tags.service';
import { NotificationsService } from '../../notifications/services/notifications.service';
import { CATEGORIES_CACHE_NAMESPACE } from '../../categories/services/categories.service';
import { TAGS_CACHE_NAMESPACE } from '../../tags/services/tags.service';
import { QueueService } from '../../queue/queue.service';
import {
	assertTransition,
	extractRoleName,
} from '../state-machine/post-status.state-machine';

import {
	POSTS_CACHE_NAMESPACE,
	ADMIN_IDS_CACHE_NAMESPACE,
	USERS_CACHE_NAMESPACE,
} from '../../shared/base/cache/cache-namespaces';
export { POSTS_CACHE_NAMESPACE, ADMIN_IDS_CACHE_NAMESPACE };

const POSTS_CACHE_TTL_MS = 30_000;
const PRIVATE_POSTS_CACHE_TTL_MS = 10_000;
const ADMIN_POSTS_CACHE_TTL_MS = 10_000;
const ADMIN_IDS_CACHE_TTL_MS = 60_000;
const PENDING_COUNT_CACHE_TTL_MS = 15_000;
const POST_DETAIL_CACHE_TTL_MS = 15_000;

@Injectable()
export class PostsService extends BaseServiceAbstract<Post> {
	constructor(
		@Inject('PostsRepositoryInterface')
		private readonly postsRepository: PostsRepositoryInterface,
		@InjectRepository(Category)
		private readonly categoryRepository: Repository<Category>,
		@InjectRepository(Tag)
		private readonly tagRepository: Repository<Tag>,
		@InjectRepository(User)
		private readonly userRepository: Repository<User>,
		private readonly tagsService: TagsService,
		@Optional() private readonly cache?: AppCacheService,
		@Optional() private readonly notificationsService?: NotificationsService,
		@Optional() private readonly queueService?: QueueService,
		@Optional()
		@InjectRepository(PostModerationLog)
		private readonly moderationLogRepository?: Repository<PostModerationLog>,
		@Optional()
		@InjectRepository(PostRevision)
		private readonly revisionRepository?: Repository<PostRevision>,
	) {
		super(postsRepository);
	}

	override async create(
		dto: CreatePostDto & { authorId?: string },
		authorId?: string,
	): Promise<Post> {
		const effectiveAuthorId = authorId || dto.authorId;
		if (!effectiveAuthorId) {
			throw new BadRequestException('authorId is required to create a post');
		}

		const slug = dto.slug
			? await this.ensureUniqueSlug(dto.slug)
			: await this.generateSlug(dto.title);

		const cleanContent = sanitizeTipTapDoc(dto.content);
		const readingTime = calculateReadingTime(cleanContent);
		const tags = await this.resolveTags(dto.tagIds, dto.tagNames);

		if (dto.categoryId) {
			await this.verifyCategory(dto.categoryId);
		}

		const post = await this.postsRepository.create({
			...dto,
			title: sanitizePlainText(dto.title),
			excerpt:
				dto.excerpt !== undefined ? sanitizePlainText(dto.excerpt) : undefined,
			metaTitle:
				dto.metaTitle !== undefined
					? sanitizePlainText(dto.metaTitle)
					: undefined,
			metaDescription:
				dto.metaDescription !== undefined
					? sanitizePlainText(dto.metaDescription)
					: undefined,
			content: cleanContent,
			slug,
			readingTime,
			authorId: effectiveAuthorId,
			status: PostStatus.DRAFT,
			level: dto.level || PostLevel.BASIC,
			tags,
		});

		await this.cache?.invalidate(POSTS_CACHE_NAMESPACE);
		return post;
	}

	async createInTransaction(
		dto: CreatePostDto,
		authorId: string,
		manager: EntityManager,
	): Promise<Post> {
		const postRepo = manager.getRepository(Post);
		const slug = dto.slug
			? await this.ensureUniqueSlug(dto.slug)
			: await this.generateSlug(dto.title);

		const cleanContent = sanitizeTipTapDoc(dto.content);
		const readingTime = calculateReadingTime(cleanContent);
		const tags = await this.resolveTagsInTransaction(
			dto.tagIds,
			dto.tagNames,
			manager,
		);

		if (dto.categoryId) {
			const catExists = await manager
				.getRepository(Category)
				.findOneBy({ id: dto.categoryId });
			if (!catExists) {
				throw new NotFoundException(`Category #${dto.categoryId} not found`);
			}
		}

		const post = postRepo.create({
			...dto,
			title: sanitizePlainText(dto.title),
			excerpt:
				dto.excerpt !== undefined ? sanitizePlainText(dto.excerpt) : undefined,
			metaTitle:
				dto.metaTitle !== undefined
					? sanitizePlainText(dto.metaTitle)
					: undefined,
			metaDescription:
				dto.metaDescription !== undefined
					? sanitizePlainText(dto.metaDescription)
					: undefined,
			content: cleanContent,
			slug,
			readingTime,
			authorId,
			status: PostStatus.DRAFT,
			level: dto.level || PostLevel.BASIC,
			tags,
		});

		const saved = await postRepo.save(post);
		await this.cache?.invalidate(POSTS_CACHE_NAMESPACE);
		return saved;
	}

	override async update(
		id: string,
		dto: UpdatePostDto,
		currentUser?: { id: string; role?: any },
	): Promise<Post> {
		const post = await this.postsRepository.findOneById(id, {
			relations: ['tags', 'category'],
		});
		if (!post) {
			throw new NotFoundException(`Post #${id} not found`);
		}

		if (currentUser) {
			this.assertOwnershipOrAdmin(post, currentUser);
		}

		let slug = post.slug;
		if (dto.slug && dto.slug !== post.slug) {
			slug = await this.ensureUniqueSlug(dto.slug, id);
		} else if (dto.title && dto.title !== post.title && !dto.slug) {
			slug = await this.generateSlug(dto.title, id);
		}

		let readingTime = post.readingTime;
		if (dto.content) {
			readingTime = calculateReadingTime(dto.content);
		}

		let tags = post.tags;
		if (dto.tagIds !== undefined || dto.tagNames !== undefined) {
			tags = await this.resolveTags(dto.tagIds, dto.tagNames);
		}

		if (dto.categoryId && dto.categoryId !== post.categoryId) {
			await this.verifyCategory(dto.categoryId);
		}

		const safeUpdates = this.pickAllowedUpdateFields(dto);
		if (safeUpdates.content) {
			safeUpdates.content = sanitizeTipTapDoc(safeUpdates.content);
			readingTime = calculateReadingTime(safeUpdates.content);
		}
		if (safeUpdates.title !== undefined) {
			safeUpdates.title = sanitizePlainText(safeUpdates.title);
		}
		if (safeUpdates.excerpt !== undefined) {
			safeUpdates.excerpt = sanitizePlainText(safeUpdates.excerpt);
		}
		if (safeUpdates.metaTitle !== undefined) {
			safeUpdates.metaTitle = sanitizePlainText(safeUpdates.metaTitle);
		}
		if (safeUpdates.metaDescription !== undefined) {
			safeUpdates.metaDescription = sanitizePlainText(
				safeUpdates.metaDescription,
			);
		}
		const updated = await this.postsRepository.update(id, {
			...safeUpdates,
			slug,
			readingTime,
			tags,
		});

		await this.cache?.invalidate(POSTS_CACHE_NAMESPACE);
		return updated;
	}

	async updateInTransaction(
		id: string,
		dto: UpdatePostDto,
		currentUser: { id: string; role?: any },
		manager: EntityManager,
	): Promise<Post & { withdrawnFromReview?: boolean }> {
		const postRepo = manager.getRepository(Post);
		const post = await postRepo.findOne({
			where: { id },
			relations: ['tags', 'category'],
		});
		if (!post) {
			throw new NotFoundException(`Post #${id} not found`);
		}

		this.assertOwnershipOrAdmin(post, currentUser);

		const prevTitle = post.title;
		const prevExcerpt = post.excerpt;
		const prevContentJson = JSON.stringify(post.content);

		let withdrawnFromReview = false;
		const roleName = extractRoleName(currentUser.role);
		if (post.status === PostStatus.PENDING && roleName !== USER_ROLE.ADMIN) {
			assertTransition(PostStatus.PENDING, PostStatus.DRAFT, currentUser.role);
			post.status = PostStatus.DRAFT;
			post.submittedAt = null as any;
			withdrawnFromReview = true;
		}

		let slug = post.slug;
		if (dto.slug && dto.slug !== post.slug) {
			slug = await this.ensureUniqueSlug(dto.slug, id);
		} else if (dto.title && dto.title !== post.title && !dto.slug) {
			slug = await this.generateSlug(dto.title, id);
		}

		let readingTime = post.readingTime;
		if (dto.content) {
			readingTime = calculateReadingTime(dto.content);
		}

		if (dto.tagIds !== undefined || dto.tagNames !== undefined) {
			post.tags = await this.resolveTagsInTransaction(
				dto.tagIds,
				dto.tagNames,
				manager,
			);
		}

		if (dto.categoryId && dto.categoryId !== post.categoryId) {
			const cat = await manager
				.getRepository(Category)
				.findOneBy({ id: dto.categoryId });
			if (!cat) {
				throw new NotFoundException(`Category #${dto.categoryId} not found`);
			}
		}

		const safeUpdates = this.pickAllowedUpdateFields(dto);
		if (safeUpdates.content) {
			safeUpdates.content = sanitizeTipTapDoc(safeUpdates.content);
			readingTime = calculateReadingTime(safeUpdates.content);
		}
		if (safeUpdates.title !== undefined) {
			safeUpdates.title = sanitizePlainText(safeUpdates.title);
		}
		if (safeUpdates.excerpt !== undefined) {
			safeUpdates.excerpt = sanitizePlainText(safeUpdates.excerpt);
		}
		if (safeUpdates.metaTitle !== undefined) {
			safeUpdates.metaTitle = sanitizePlainText(safeUpdates.metaTitle);
		}
		if (safeUpdates.metaDescription !== undefined) {
			safeUpdates.metaDescription = sanitizePlainText(
				safeUpdates.metaDescription,
			);
		}
		Object.assign(post, {
			...safeUpdates,
			slug,
			readingTime,
		});

		const saved = await postRepo.save(post);

		if (withdrawnFromReview) {
			await this.recordModerationLog(
				saved.id,
				PostModerationAction.WITHDRAWN,
				currentUser.id,
				'Author edited pending post',
				manager,
			);
		}

		const contentChanged =
			saved.title !== prevTitle ||
			saved.excerpt !== prevExcerpt ||
			JSON.stringify(saved.content) !== prevContentJson;
		if (contentChanged) {
			await this.createRevision(saved, currentUser.id, manager);
		}

		await this.cache?.invalidate(POSTS_CACHE_NAMESPACE);
		if (withdrawnFromReview) {
			return Object.assign(saved, { withdrawnFromReview: true });
		}
		return saved;
	}

	async softDeleteInTransaction(
		id: string,
		currentUser: { id: string; role?: any },
		manager: EntityManager,
	): Promise<void> {
		const postRepo = manager.getRepository(Post);
		const post = await postRepo.findOne({
			where: { id },
			relations: ['tags'],
		});
		if (!post) {
			throw new NotFoundException(`Post #${id} not found`);
		}
		this.assertOwnershipOrAdmin(post, currentUser);

		const wasPublished = post.status === PostStatus.PUBLISHED;
		const tagIds = post.tags?.map((t) => t.id) || [];
		await postRepo.softRemove(post);

		if (wasPublished) {
			await this.adjustCountsOnUnpublishInTransaction(
				post.authorId,
				post.categoryId,
				tagIds,
				manager,
			);
		}

		await this.cache?.invalidate(POSTS_CACHE_NAMESPACE);
		await this.invalidateAggregateCountCaches();
	}

	async restoreInTransaction(
		id: string,
		currentUser: { id: string; role?: any },
		manager: EntityManager,
	): Promise<Post> {
		const postRepo = manager.getRepository(Post);
		const post = await postRepo.findOne({
			where: { id },
			relations: ['tags'],
			withDeleted: true,
		});
		if (!post) {
			throw new NotFoundException(`Post #${id} not found`);
		}
		this.assertOwnershipOrAdmin(post, currentUser);

		if (!post.deleted_at) {
			return post;
		}

		await postRepo.restore(id);
		post.deleted_at = null as any;

		if (post.status === PostStatus.PUBLISHED) {
			const tagIds = post.tags?.map((t) => t.id) || [];
			await this.adjustCountsOnPublishInTransaction(
				post.authorId,
				post.categoryId,
				tagIds,
				manager,
			);
		}

		await this.recordModerationLog(
			post.id,
			PostModerationAction.RESTORED,
			currentUser.id,
			undefined,
			manager,
		);

		await this.cache?.invalidate(POSTS_CACHE_NAMESPACE);
		await this.invalidateAggregateCountCaches();
		return post;
	}

	async getAdminUserIds(): Promise<string[]> {
		const fetchAdmins = async () => {
			const admins = await this.userRepository.find({
				where: {
					isActive: true,
					role: { name: USER_ROLE.ADMIN },
				},
				select: ['id'],
			});
			return admins.map((a) => a.id);
		};

		if (!this.cache) {
			return fetchAdmins();
		}

		return this.cache.getOrSet(
			ADMIN_IDS_CACHE_NAMESPACE,
			'admin-ids',
			ADMIN_IDS_CACHE_TTL_MS,
			fetchAdmins,
		);
	}

	async submit(
		id: string,
		currentUser: { id: string; role?: any },
		manager?: EntityManager,
	): Promise<Post> {
		const postRepo = manager ? manager.getRepository(Post) : null;
		const post = postRepo
			? await postRepo.findOneBy({ id })
			: await this.postsRepository.findOneById(id);
		if (!post) throw new NotFoundException(`Post #${id} not found`);
		this.assertOwnershipOrAdmin(post, currentUser);
		assertTransition(post.status, PostStatus.PENDING, currentUser.role);

		const submittedAt = new Date();
		let updated: Post;
		if (postRepo) {
			post.status = PostStatus.PENDING;
			post.submittedAt = submittedAt;
			updated = await postRepo.save(post);
		} else {
			updated = await this.postsRepository.update(id, {
				status: PostStatus.PENDING,
				submittedAt,
			});
		}

		await this.recordModerationLog(
			updated.id,
			PostModerationAction.SUBMITTED,
			currentUser.id,
			undefined,
			manager,
		);
		await this.createRevision(updated, currentUser.id, manager);
		await this.cache?.invalidate(POSTS_CACHE_NAMESPACE);

		if (this.notificationsService && !manager) {
			await this.notifyAdminsPending(updated, currentUser.id);
		}

		return updated;
	}

	async notifyAdminsPending(post: Post, actorId: string): Promise<void> {
		if (!this.notificationsService) return;
		try {
			const adminIds = await this.getAdminUserIds();
			if (adminIds.length) {
				await this.notificationsService.createMany(
					adminIds.map((adminId) => ({
						type: NotificationType.POST_PENDING,
						title: 'Bài viết mới chờ duyệt',
						message: `Bài viết "${post.title}" vừa được gửi chờ quản trị viên duyệt.`,
						userId: adminId,
						actorId,
						data: {
							postId: post.id,
							slug: post.slug,
							authorId: post.authorId,
						},
					})),
				);
			}
		} catch {
			// Notification failure must not fail the main request
		}
	}

	async publishInTransaction(
		id: string,
		currentUser: { id: string; role?: any },
		manager: EntityManager,
	): Promise<{ post: Post; isFirstPublish: boolean }> {
		const postRepo = manager.getRepository(Post);
		const post = await postRepo.findOne({
			where: { id },
			relations: ['tags'],
		});
		if (!post) throw new NotFoundException(`Post #${id} not found`);
		this.assertOwnershipOrAdmin(post, currentUser);
		assertTransition(post.status, PostStatus.PUBLISHED, currentUser.role);

		const isFirstPublish = !post.publishedAt;
		const now = new Date();
		post.status = PostStatus.PUBLISHED;
		post.publishedAt = post.publishedAt ?? now;
		post.approvedById = currentUser.id;
		post.approvedAt = now;
		const saved = await postRepo.save(post);

		const tagIds = post.tags?.map((t) => t.id) || [];
		await this.adjustCountsOnPublishInTransaction(
			post.authorId,
			post.categoryId,
			tagIds,
			manager,
		);
		await this.recordModerationLog(
			saved.id,
			PostModerationAction.PUBLISHED,
			currentUser.id,
			undefined,
			manager,
		);
		await this.createRevision(saved, currentUser.id, manager);
		await this.cache?.invalidate(POSTS_CACHE_NAMESPACE);
		await this.invalidateAggregateCountCaches();

		return { post: saved, isFirstPublish };
	}

	async archive(
		id: string,
		currentUser: { id: string; role?: any },
		manager?: EntityManager,
	): Promise<Post> {
		const postRepo = manager ? manager.getRepository(Post) : null;
		const post = postRepo
			? await postRepo.findOne({ where: { id }, relations: ['tags'] })
			: await this.postsRepository.findOneById(id, {
					relations: ['tags'],
				});
		if (!post) throw new NotFoundException(`Post #${id} not found`);
		this.assertOwnershipOrAdmin(post, currentUser);
		assertTransition(post.status, PostStatus.ARCHIVED, currentUser.role);

		const wasPublished = post.status === PostStatus.PUBLISHED;
		const tagIds = post.tags?.map((t) => t.id) || [];
		let updated: Post;
		if (postRepo) {
			post.status = PostStatus.ARCHIVED;
			updated = await postRepo.save(post);
			if (wasPublished) {
				await this.adjustCountsOnUnpublishInTransaction(
					post.authorId,
					post.categoryId,
					tagIds,
					manager!,
				);
			}
		} else {
			updated = await this.postsRepository.update(id, {
				status: PostStatus.ARCHIVED,
			});
			if (wasPublished) {
				await this.adjustCountsOnUnpublish(
					post.authorId,
					post.categoryId,
					tagIds,
				);
			}
		}

		await this.recordModerationLog(
			updated.id,
			PostModerationAction.ARCHIVED,
			currentUser.id,
			undefined,
			manager,
		);
		await this.createRevision(updated, currentUser.id, manager);
		await this.cache?.invalidate(POSTS_CACHE_NAMESPACE);
		await this.invalidateAggregateCountCaches();

		if (
			currentUser.id !== post.authorId &&
			this.notificationsService &&
			!manager
		) {
			await this.notifyAuthorArchived(updated, currentUser.id);
		}

		return updated;
	}

	async notifyAuthorArchived(post: Post, actorId: string): Promise<void> {
		if (!this.notificationsService || actorId === post.authorId) return;
		try {
			await this.notificationsService.create({
				type: NotificationType.SYSTEM,
				title: 'Bài viết của bạn đã bị lưu trữ',
				message: `Bài viết "${post.title}" đã được quản trị viên chuyển sang trạng thái lưu trữ.`,
				userId: post.authorId,
				actorId,
				data: {
					postId: post.id,
					slug: post.slug,
					action: 'POST_ARCHIVED',
				},
			});
		} catch {
			// Notification failure must not fail the main request
		}
	}

	async approveInTransaction(
		id: string,
		adminId: string,
		manager: EntityManager,
	): Promise<{ post: Post; isFirstPublish: boolean }> {
		const postRepo = manager.getRepository(Post);
		const post = await postRepo.findOne({
			where: { id },
			relations: ['tags'],
		});
		if (!post) throw new NotFoundException(`Post #${id} not found`);
		assertTransition(post.status, PostStatus.PUBLISHED, USER_ROLE.ADMIN);

		const isFirstPublish = !post.publishedAt;
		const now = new Date();
		post.status = PostStatus.PUBLISHED;
		post.publishedAt = post.publishedAt ?? now;
		post.approvedById = adminId;
		post.approvedAt = now;
		post.rejectReason = null;
		const saved = await postRepo.save(post);

		const tagIds = post.tags?.map((t) => t.id) || [];
		await this.adjustCountsOnPublishInTransaction(
			post.authorId,
			post.categoryId,
			tagIds,
			manager,
		);
		await this.recordModerationLog(
			saved.id,
			PostModerationAction.APPROVED,
			adminId,
			undefined,
			manager,
		);
		await this.createRevision(saved, adminId, manager);
		await this.cache?.invalidate(POSTS_CACHE_NAMESPACE);
		await this.invalidateAggregateCountCaches();

		return { post: saved, isFirstPublish };
	}

	async rejectInTransaction(
		id: string,
		adminId: string,
		reason: string,
		manager: EntityManager,
	): Promise<Post> {
		const trimmedReason = reason?.trim();
		if (
			!trimmedReason ||
			trimmedReason.length < 5 ||
			trimmedReason.length > 1000
		) {
			throw new BadRequestException(
				'Rejection reason must be between 5 and 1000 characters',
			);
		}

		const postRepo = manager.getRepository(Post);
		const post = await postRepo.findOneBy({ id });
		if (!post) throw new NotFoundException(`Post #${id} not found`);
		assertTransition(post.status, PostStatus.DRAFT, USER_ROLE.ADMIN);

		post.status = PostStatus.DRAFT;
		post.rejectReason = trimmedReason;
		const saved = await postRepo.save(post);

		await this.recordModerationLog(
			saved.id,
			PostModerationAction.REJECTED,
			adminId,
			trimmedReason,
			manager,
		);
		await this.createRevision(saved, adminId, manager);
		await this.cache?.invalidate(POSTS_CACHE_NAMESPACE);

		return saved;
	}

	async notifyAfterApprove(
		post: Post,
		adminId: string,
		isFirstPublish: boolean,
	): Promise<void> {
		try {
			await this.notificationsService?.create({
				type: NotificationType.POST_APPROVED,
				title: 'Bài viết của bạn đã được duyệt',
				message: `Bài viết "${post.title}" đã được duyệt và xuất bản.`,
				userId: post.authorId,
				actorId: adminId,
				data: { postId: post.id, slug: post.slug },
			});
		} catch {
			// Notification failure must not fail the main request
		}

		if (isFirstPublish) {
			await this.enqueuePostPublishedFanOut(post.id);
		}
	}

	async notifyAfterReject(
		post: Post,
		adminId: string,
		reason: string,
	): Promise<void> {
		try {
			await this.notificationsService?.create({
				type: NotificationType.POST_REJECTED,
				title: 'Bài viết bị từ chối duyệt',
				message: `Bài viết "${post.title}" bị từ chối: ${reason.trim()}`,
				userId: post.authorId,
				actorId: adminId,
				data: { postId: post.id, slug: post.slug, reason: reason.trim() },
			});
		} catch {
			// Notification failure must not fail the main request
		}
	}

	async enqueuePostPublishedFanOut(postId: string): Promise<void> {
		if (!this.queueService) return;
		try {
			await this.queueService.addPostPublishedFanOutJob({ postId });
		} catch {
			// Enqueue failure must not fail the main request
		}
	}

	async scheduleInTransaction(
		id: string,
		scheduledAtInput: string,
		adminId: string,
		manager: EntityManager,
	): Promise<{ post: Post; scheduledAt: Date }> {
		const scheduledDate = new Date(scheduledAtInput);
		if (
			Number.isNaN(scheduledDate.getTime()) ||
			scheduledDate.getTime() <= Date.now()
		) {
			throw new BadRequestException('scheduledAt must be a valid future date');
		}

		const postRepo = manager.getRepository(Post);
		const post = await postRepo.findOneBy({ id });
		if (!post) throw new NotFoundException(`Post #${id} not found`);
		assertTransition(post.status, PostStatus.SCHEDULED, USER_ROLE.ADMIN);

		post.status = PostStatus.SCHEDULED;
		post.scheduledAt = scheduledDate;
		post.approvedById = adminId;
		const saved = await postRepo.save(post);

		await this.recordModerationLog(
			saved.id,
			PostModerationAction.SCHEDULED,
			adminId,
			`Scheduled for ${scheduledDate.toISOString()}`,
			manager,
		);
		await this.createRevision(saved, adminId, manager);
		await this.cache?.invalidate(POSTS_CACHE_NAMESPACE);

		return { post: saved, scheduledAt: scheduledDate };
	}

	async cancelScheduleInTransaction(
		id: string,
		adminId: string,
		manager: EntityManager,
	): Promise<Post> {
		const postRepo = manager.getRepository(Post);
		const post = await postRepo.findOneBy({ id });
		if (!post) throw new NotFoundException(`Post #${id} not found`);
		if (post.status !== PostStatus.SCHEDULED) {
			throw new BadRequestException('Only SCHEDULED posts can be unscheduled');
		}
		assertTransition(post.status, PostStatus.DRAFT, USER_ROLE.ADMIN);

		post.status = PostStatus.DRAFT;
		post.scheduledAt = null as any;
		const saved = await postRepo.save(post);

		await this.recordModerationLog(
			saved.id,
			PostModerationAction.SCHEDULE_CANCELLED,
			adminId,
			undefined,
			manager,
		);
		await this.createRevision(saved, adminId, manager);
		await this.cache?.invalidate(POSTS_CACHE_NAMESPACE);

		return saved;
	}

	async schedulePublishJob(postId: string, scheduledAt: Date): Promise<void> {
		if (!this.queueService) return;
		try {
			await this.queueService.schedulePostPublishJob(postId, scheduledAt);
		} catch {
			// Best-effort enqueue; overdue cron scan provides fallback
		}
	}

	async cancelScheduledJobIfAny(postId: string): Promise<void> {
		if (!this.queueService) return;
		try {
			await this.queueService.cancelScheduledPostPublishJob(postId);
		} catch {
			// Best-effort cleanup
		}
	}

	async publishScheduledPost(postId: string): Promise<boolean> {
		const result = await this.userRepository.manager.transaction(
			async (manager) => {
				const postRepo = manager.getRepository(Post);
				const post = await postRepo.findOne({
					where: { id: postId },
					relations: ['tags'],
				});
				if (!post || post.status !== PostStatus.SCHEDULED) {
					return null;
				}
				assertTransition(post.status, PostStatus.PUBLISHED, USER_ROLE.ADMIN);

				const isFirstPublish = !post.publishedAt;
				const now = new Date();
				post.status = PostStatus.PUBLISHED;
				post.publishedAt = post.publishedAt ?? now;
				post.approvedAt = now;
				post.scheduledAt = null as any;
				const saved = await postRepo.save(post);

				const tagIds = post.tags?.map((t) => t.id) || [];
				await this.adjustCountsOnPublishInTransaction(
					post.authorId,
					post.categoryId,
					tagIds,
					manager,
				);
				await this.recordModerationLog(
					saved.id,
					PostModerationAction.PUBLISHED,
					post.approvedById,
					'Published by scheduled job',
					manager,
				);
				await this.createRevision(saved, post.approvedById, manager);
				await this.cache?.invalidate(POSTS_CACHE_NAMESPACE);
				await this.invalidateAggregateCountCaches();

				return { post: saved, isFirstPublish };
			},
		);

		if (!result) return false;
		await this.notifyAfterApprove(
			result.post,
			result.post.approvedById || result.post.authorId,
			result.isFirstPublish,
		);
		return true;
	}

	async publishOverdueScheduledPosts(): Promise<number> {
		const overdue = await this.userRepository.manager.getRepository(Post).find({
			where: {
				status: PostStatus.SCHEDULED,
				scheduledAt: LessThanOrEqual(new Date()),
			},
			select: ['id'],
			take: 50,
		});
		let published = 0;
		for (const item of overdue) {
			if (await this.publishScheduledPost(item.id)) {
				published++;
			}
		}
		return published;
	}

	async findPublic(query: QueryPostDto): Promise<FindAllResponse<Post>> {
		if (!this.cache) {
			return this.postsRepository.findPublic(query);
		}

		return this.cache.getOrSet(
			POSTS_CACHE_NAMESPACE,
			AppCacheKeyBuilder.build({
				route: '/posts',
				query: {
					offset: query.offset,
					limit: query.limit,
					categoryId: query.categoryId ?? '',
					tag: query.tag ?? '',
					level: query.level ?? '',
					authorId: query.authorId ?? '',
					search: query.search ?? '',
					sort: query.sort ?? 'newest',
					isFeatured: query.isFeatured ? '1' : '',
					isEditorsChoice: query.isEditorsChoice ? '1' : '',
				},
			}),
			POSTS_CACHE_TTL_MS,
			() => this.postsRepository.findPublic(query),
		);
	}

	async findRelated(slug: string, limit = 5): Promise<Post[]> {
		const safeLimit = Math.min(20, Math.max(1, Math.floor(limit || 5)));

		const load = async () => {
			const post = await this.postsRepository.findBySlug(slug);
			if (!post || post.status !== PostStatus.PUBLISHED) {
				throw new NotFoundException(`Post with slug "${slug}" not found`);
			}
			const tagIds = post.tags?.map((t) => t.id) || [];
			return this.postsRepository.findRelatedPosts(
				post.id,
				post.categoryId,
				tagIds,
				safeLimit,
			);
		};

		if (!this.cache) {
			return load();
		}

		return this.cache.getOrSet(
			POSTS_CACHE_NAMESPACE,
			AppCacheKeyBuilder.build({
				route: '/posts/related',
				params: { slug },
				query: { limit: safeLimit },
			}),
			POSTS_CACHE_TTL_MS,
			load,
		);
	}

	async getPublicAuthorProfile(
		identifier: string,
		offset = 0,
		limit = 10,
	): Promise<{
		author: Record<string, any>;
		posts: FindAllResponse<Post>;
	}> {
		const isUUID =
			/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
				identifier,
			);
		const user = await this.userRepository.findOne({
			where: isUUID
				? { id: identifier, isActive: true }
				: { username: identifier, isActive: true },
		});
		if (!user) {
			throw new NotFoundException(`Author "${identifier}" not found`);
		}

		const safeLimit = Math.min(50, Math.max(1, Math.floor(limit || 10)));
		const safeOffset = Math.max(0, Math.floor(offset || 0));

		const posts = await this.postsRepository.findPublic({
			authorId: user.id,
			offset: safeOffset,
			limit: safeLimit,
		});

		return {
			author: {
				id: user.id,
				username: user.username,
				first_name: user.first_name,
				last_name: user.last_name,
				fullName: `${user.first_name} ${user.last_name}`.trim(),
				avatar: user.avatarUrl || user.avatar,
				bio: user.bio,
				headline: user.headline,
				socialLinks: user.socialLinks ?? {},
				postCount: user.postCount ?? 0,
			},
			posts,
		};
	}

	async search(dto: SearchPostDto): Promise<FindAllResponse<Post>> {
		const limit = dto.limit || 10;
		const offset =
			dto.offset !== undefined ? dto.offset : ((dto.page || 1) - 1) * limit;

		const query: QueryPostDto = {
			search: dto.q,
			limit,
			offset,
		};

		return this.findPublic(query);
	}

	async generateSitemapXml(baseUrl = 'https://blog.tech'): Promise<string> {
		const { items: posts } = await this.postsRepository.findPublic({
			limit: 1000,
			offset: 0,
		});

		const urls: string[] = [
			`  <url>\n    <loc>${baseUrl}</loc>\n    <changefreq>daily</changefreq>\n    <priority>1.0</priority>\n  </url>`,
		];

		for (const post of posts) {
			const lastmod = (
				post.updated_at ||
				post.publishedAt ||
				new Date()
			).toISOString();
			urls.push(
				`  <url>\n    <loc>${baseUrl}/posts/${post.slug}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>`,
			);
		}

		return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`;
	}

	private async invalidateAggregateCountCaches(): Promise<void> {
		await this.cache?.invalidate(USERS_CACHE_NAMESPACE);
		await this.cache?.invalidate(CATEGORIES_CACHE_NAMESPACE);
		await this.cache?.invalidate(TAGS_CACHE_NAMESPACE);
	}

	private async getPostDetailCached(
		cacheKey: string,
		loader: () => Promise<Post | null>,
	): Promise<Post | null> {
		if (!this.cache) {
			return loader();
		}
		return this.cache.getOrSet(
			POSTS_CACHE_NAMESPACE,
			AppCacheKeyBuilder.build({
				route: '/posts/detail',
				params: { key: cacheKey },
			}),
			POST_DETAIL_CACHE_TTL_MS,
			loader,
		);
	}

	async findBySlug(
		slug: string,
		viewer?: { userId?: string; ip?: string },
	): Promise<Post> {
		const post = await this.getPostDetailCached(`slug:${slug}`, () =>
			this.postsRepository.findBySlug(slug),
		);
		if (!post || post.status !== PostStatus.PUBLISHED) {
			throw new NotFoundException(`Post with slug "${slug}" not found`);
		}

		if (await this.shouldCountView(post.id, viewer)) {
			this.postsRepository.incrementView(post.id).catch(() => {});
		}

		return post;
	}

	async findByIdOrSlug(
		identifier: string,
		viewer?: { userId?: string; ip?: string },
	): Promise<Post> {
		const isUUID =
			/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
				identifier,
			);
		if (isUUID) {
			const post = await this.getPostDetailCached(`id:${identifier}`, () =>
				this.postsRepository.findOneById(identifier, {
					relations: ['category', 'tags'],
				}),
			);
			if (post && post.status === PostStatus.PUBLISHED) {
				if (await this.shouldCountView(post.id, viewer)) {
					this.postsRepository.incrementView(post.id).catch(() => {});
				}
				return post;
			}
		}
		return this.findBySlug(identifier, viewer);
	}

	private async shouldCountView(
		postId: string,
		viewer?: { userId?: string; ip?: string },
	): Promise<boolean> {
		if (
			!this.cache ||
			typeof this.cache.setIfAbsent !== 'function' ||
			!viewer ||
			(!viewer.userId && !viewer.ip)
		) {
			return true;
		}

		const ttlSeconds = Number(process.env.POST_VIEW_DEDUP_TTL_SECONDS ?? 1800);
		if (!Number.isFinite(ttlSeconds) || ttlSeconds <= 0) {
			return true;
		}

		const identity = viewer.userId
			? viewer.userId
			: crypto
					.createHash('sha256')
					.update(`${process.env.POST_VIEW_IP_SALT || ''}:${viewer.ip}`)
					.digest('hex');

		const key = `post:view:${postId}:${identity}`;
		return this.cache.setIfAbsent(key, '1', ttlSeconds);
	}

	async findMyPosts(
		authorId: string,
		query: QueryPostDto,
	): Promise<FindAllResponse<Post>> {
		if (!this.cache) {
			return this.postsRepository.findMyPosts(authorId, query);
		}

		return this.cache.getOrSet(
			POSTS_CACHE_NAMESPACE,
			AppCacheKeyBuilder.build({
				route: '/posts/my',
				params: { authorId },
				query: {
					status: query.status ?? '',
					categoryId: query.categoryId ?? '',
					search: query.search ?? '',
					offset: query.offset ?? 0,
					limit: query.limit ?? 10,
				},
			}),
			PRIVATE_POSTS_CACHE_TTL_MS,
			() => this.postsRepository.findMyPosts(authorId, query),
		);
	}

	async findMyPostById(id: string, authorId: string): Promise<Post> {
		const post = await this.postsRepository.findOneById(id, {
			relations: ['category', 'tags'],
		});
		if (!post) {
			throw new NotFoundException(`Post #${id} not found`);
		}
		if (post.authorId !== authorId) {
			throw new ForbiddenException('You do not own this post');
		}
		return post;
	}

	async findAllAdmin(query: QueryPostDto): Promise<FindAllResponse<Post>> {
		if (!this.cache) {
			return this.postsRepository.findAllAdmin(query);
		}

		return this.cache.getOrSet(
			POSTS_CACHE_NAMESPACE,
			AppCacheKeyBuilder.build({
				route: '/admin/posts',
				query: {
					status: query.status ?? '',
					authorId: query.authorId ?? '',
					categoryId: query.categoryId ?? '',
					search: query.search ?? '',
					sort: query.sort ?? '',
					offset: query.offset ?? 0,
					limit: query.limit ?? 10,
				},
			}),
			ADMIN_POSTS_CACHE_TTL_MS,
			() => this.postsRepository.findAllAdmin(query),
		);
	}

	async getPendingCount(): Promise<{ count: number }> {
		if (!this.cache) {
			const count = await this.postsRepository.countPending();
			return { count };
		}

		const count = await this.cache.getOrSet(
			POSTS_CACHE_NAMESPACE,
			'admin-pending-count',
			PENDING_COUNT_CACHE_TTL_MS,
			() => this.postsRepository.countPending(),
		);
		return { count };
	}

	async getModerationLogs(
		postId: string,
		currentUser: { id: string; role?: any },
	): Promise<PostModerationLog[]> {
		const post = await this.postsRepository.findOneById(postId);
		if (!post) throw new NotFoundException(`Post #${postId} not found`);
		this.assertOwnershipOrAdmin(post, currentUser);

		if (!this.moderationLogRepository) return [];
		return this.moderationLogRepository.find({
			where: { postId },
			relations: ['actor'],
			order: { created_at: 'DESC' },
		});
	}

	async getRevisions(
		postId: string,
		currentUser: { id: string; role?: any },
	): Promise<PostRevision[]> {
		const post = await this.postsRepository.findOneById(postId);
		if (!post) throw new NotFoundException(`Post #${postId} not found`);
		this.assertOwnershipOrAdmin(post, currentUser);

		if (!this.revisionRepository) return [];
		return this.revisionRepository.find({
			where: { postId },
			order: { version: 'DESC' },
		});
	}

	async restoreRevisionInTransaction(
		postId: string,
		version: number,
		currentUser: { id: string; role?: any },
		manager: EntityManager,
	): Promise<Post & { withdrawnFromReview?: boolean }> {
		const postRepo = manager.getRepository(Post);
		const post = await postRepo.findOne({
			where: { id: postId },
			relations: ['tags', 'category'],
		});
		if (!post) throw new NotFoundException(`Post #${postId} not found`);
		this.assertOwnershipOrAdmin(post, currentUser);

		const revision = await manager
			.getRepository(PostRevision)
			.findOneBy({ postId, version });
		if (!revision) {
			throw new NotFoundException(
				`Revision v${version} for post #${postId} not found`,
			);
		}

		let withdrawnFromReview = false;
		const roleName = extractRoleName(currentUser.role);
		if (post.status === PostStatus.PENDING && roleName !== USER_ROLE.ADMIN) {
			assertTransition(PostStatus.PENDING, PostStatus.DRAFT, currentUser.role);
			post.status = PostStatus.DRAFT;
			post.submittedAt = null as any;
			withdrawnFromReview = true;
		}

		post.title = revision.title;
		post.content = revision.content;
		post.excerpt = revision.excerpt;
		post.readingTime = calculateReadingTime(revision.content);

		const saved = await postRepo.save(post);

		if (withdrawnFromReview) {
			await this.recordModerationLog(
				saved.id,
				PostModerationAction.WITHDRAWN,
				currentUser.id,
				`Author restored revision v${version} on pending post`,
				manager,
			);
		}
		await this.createRevision(saved, currentUser.id, manager);
		await this.cache?.invalidate(POSTS_CACHE_NAMESPACE);

		if (withdrawnFromReview) {
			return Object.assign(saved, { withdrawnFromReview: true });
		}
		return saved;
	}

	async getPostPreview(
		id: string,
		currentUser: { id: string; role?: any },
	): Promise<Record<string, any>> {
		const post = await this.postsRepository.findOneById(id, {
			relations: ['author', 'category', 'tags'],
		});
		if (!post) throw new NotFoundException(`Post #${id} not found`);
		this.assertOwnershipOrAdmin(post, currentUser);
		return this.toSafePreviewResponse(post);
	}

	async generatePreviewToken(
		id: string,
		currentUser: { id: string; role?: any },
	): Promise<{ token: string; expiresAt: Date }> {
		const post = await this.postsRepository.findOneById(id);
		if (!post) throw new NotFoundException(`Post #${id} not found`);
		this.assertOwnershipOrAdmin(post, currentUser);

		const ttlMs = this.parseTtlMs(process.env.POST_PREVIEW_TOKEN_TTL || '24h');
		const exp = Date.now() + ttlMs;
		const payloadB64 = Buffer.from(
			JSON.stringify({ postId: post.id, exp }),
		).toString('base64url');
		const sig = this.signPreviewPayload(payloadB64);

		return {
			token: `${payloadB64}.${sig}`,
			expiresAt: new Date(exp),
		};
	}

	async getPostByPreviewToken(token: string): Promise<Record<string, any>> {
		const parts = token?.split('.');
		if (!parts || parts.length !== 2) {
			throw new UnauthorizedException('Invalid preview token');
		}
		const [payloadB64, providedSig] = parts;
		const expectedSig = this.signPreviewPayload(payloadB64);

		const providedBuf = Buffer.from(providedSig);
		const expectedBuf = Buffer.from(expectedSig);
		if (
			providedBuf.length !== expectedBuf.length ||
			!crypto.timingSafeEqual(providedBuf, expectedBuf)
		) {
			throw new UnauthorizedException('Invalid preview token');
		}

		let payload: { postId?: string; exp?: number };
		try {
			payload = JSON.parse(
				Buffer.from(payloadB64, 'base64url').toString('utf8'),
			);
		} catch {
			throw new UnauthorizedException('Invalid preview token');
		}

		if (!payload.postId || !payload.exp || Date.now() > payload.exp) {
			throw new UnauthorizedException('Preview token has expired');
		}

		const post = await this.postsRepository.findOneById(payload.postId, {
			relations: ['author', 'category', 'tags'],
		});
		if (!post) {
			throw new NotFoundException('Post not found');
		}
		return this.toSafePreviewResponse(post);
	}

	private toSafePreviewResponse(post: Post): Record<string, any> {
		const safeAuthor = post.author
			? {
					id: post.author.id,
					first_name: post.author.first_name,
					last_name: post.author.last_name,
					username: post.author.username,
					fullName: post.author.fullName,
					avatar: post.author.avatar,
					bio: post.author.bio,
				}
			: undefined;

		return {
			id: post.id,
			title: post.title,
			slug: post.slug,
			content: post.content,
			excerpt: post.excerpt,
			coverImage: post.coverImage,
			status: post.status,
			level: post.level,
			readingTime: post.readingTime,
			publishedAt: post.publishedAt,
			created_at: post.created_at,
			updated_at: post.updated_at,
			category: post.category,
			tags: post.tags,
			author: safeAuthor,
			isPreview: true,
		};
	}

	private signPreviewPayload(payloadB64: string): string {
		const secret =
			process.env.POST_PREVIEW_SECRET || process.env.JWT_ACCESS_TOKEN_SECRET;
		if (!secret) {
			throw new Error(
				'POST_PREVIEW_SECRET or JWT_ACCESS_TOKEN_SECRET must be configured',
			);
		}
		return crypto
			.createHmac('sha256', secret)
			.update(payloadB64)
			.digest('base64url');
	}

	private parseTtlMs(ttl: string): number {
		const match = /^(\d+)([smhd])$/i.exec(ttl.trim());
		if (!match) return 24 * 60 * 60 * 1000;
		const val = Number(match[1]);
		switch (match[2].toLowerCase()) {
			case 's':
				return val * 1000;
			case 'm':
				return val * 60 * 1000;
			case 'h':
				return val * 60 * 60 * 1000;
			case 'd':
				return val * 24 * 60 * 60 * 1000;
			default:
				return 24 * 60 * 60 * 1000;
		}
	}

	private async recordModerationLog(
		postId: string,
		action: PostModerationAction,
		actorId?: string,
		reason?: string,
		manager?: EntityManager,
	): Promise<void> {
		const repo = manager
			? manager.getRepository(PostModerationLog)
			: this.moderationLogRepository;
		if (!repo || typeof repo.create !== 'function') return;

		await repo.save(
			repo.create({
				postId,
				action,
				actorId,
				reason,
			}),
		);
	}

	private async createRevision(
		post: Post,
		actorId?: string,
		manager?: EntityManager,
	): Promise<void> {
		const repo = manager
			? manager.getRepository(PostRevision)
			: this.revisionRepository;
		if (!repo || typeof repo.create !== 'function') return;

		const latest = await repo.findOne({
			where: { postId: post.id },
			order: { version: 'DESC' },
		});
		const nextVersion = (latest?.version ?? 0) + 1;

		await repo.save(
			repo.create({
				postId: post.id,
				version: nextVersion,
				title: post.title,
				content: post.content,
				excerpt: post.excerpt,
				status: post.status,
				createdBy: actorId,
			}),
		);

		const maxRevisions = Number(process.env.POST_MAX_REVISIONS) || 50;
		const total = await repo.count({ where: { postId: post.id } });
		if (total > maxRevisions) {
			const toRemove = await repo.find({
				where: { postId: post.id },
				order: { version: 'ASC' },
				take: total - maxRevisions,
				select: ['id'],
			});
			if (toRemove.length) {
				await repo.delete(toRemove.map((r) => r.id));
			}
		}
	}

	private pickAllowedUpdateFields(dto: UpdatePostDto): Partial<Post> {
		const allowed: Partial<Post> = {};
		const fields: Array<keyof UpdatePostDto> = [
			'title',
			'excerpt',
			'coverImage',
			'content',
			'level',
			'categoryId',
			'metaTitle',
			'metaDescription',
		];
		for (const field of fields) {
			if (dto[field] !== undefined) {
				(allowed as any)[field] = dto[field];
			}
		}
		return allowed;
	}

	private assertOwnershipOrAdmin(
		post: Post,
		user: { id: string; role?: any },
	): void {
		const roleName =
			typeof user.role === 'object' ? user.role?.name : user.role;
		if (post.authorId !== user.id && roleName !== USER_ROLE.ADMIN) {
			throw new ForbiddenException('You can only manage your own posts');
		}
	}

	private async resolveTags(
		tagIds?: string[],
		tagNames?: string[],
	): Promise<Tag[]> {
		const tags: Tag[] = [];
		if (tagIds?.length) {
			const found = await this.tagRepository.find({
				where: { id: In(tagIds) },
			});
			tags.push(...found);
		}
		if (tagNames?.length) {
			const onTheFly = await this.tagsService.findOrCreateMany(tagNames);
			for (const t of onTheFly) {
				if (!tags.some((existing) => existing.id === t.id)) {
					tags.push(t);
				}
			}
		}
		return tags;
	}

	private async resolveTagsInTransaction(
		tagIds?: string[],
		tagNames?: string[],
		manager?: EntityManager,
	): Promise<Tag[]> {
		const tags: Tag[] = [];
		if (tagIds?.length) {
			const found = await manager.getRepository(Tag).find({
				where: { id: In(tagIds) },
			});
			tags.push(...found);
		}
		if (tagNames?.length) {
			const onTheFly = await this.tagsService.findOrCreateMany(
				tagNames,
				manager,
			);
			for (const t of onTheFly) {
				if (!tags.some((existing) => existing.id === t.id)) {
					tags.push(t);
				}
			}
		}
		return tags;
	}

	private async verifyCategory(categoryId: string): Promise<Category> {
		const category = await this.categoryRepository.findOneBy({
			id: categoryId,
		});
		if (!category) {
			throw new NotFoundException(`Category #${categoryId} not found`);
		}
		return category;
	}

	private async generateSlug(
		title: string,
		excludeId?: string,
	): Promise<string> {
		return generateUniqueSlug(title, (s) =>
			this.postsRepository.checkSlugExists(s, excludeId),
		);
	}

	private async ensureUniqueSlug(
		slug: string,
		excludeId?: string,
	): Promise<string> {
		const exists = await this.postsRepository.checkSlugExists(slug, excludeId);
		if (exists) {
			throw new ConflictException(`Post slug "${slug}" is already taken`);
		}
		return slug;
	}

	private async adjustCountsOnUnpublish(
		authorId: string,
		categoryId?: string,
		tagIds?: string[],
	): Promise<void> {
		await this.userRepository
			.createQueryBuilder()
			.update(User)
			.set({
				postCount: () => 'GREATEST(0, "postCount" - 1)',
			})
			.where('id = :id', { id: authorId })
			.execute();

		if (categoryId) {
			await this.categoryRepository
				.createQueryBuilder()
				.update(Category)
				.set({
					postCount: () => 'GREATEST(0, "postCount" - 1)',
				})
				.where('id = :id', { id: categoryId })
				.execute();
		}

		if (tagIds?.length) {
			await this.tagRepository
				.createQueryBuilder()
				.update(Tag)
				.set({
					usageCount: () => 'GREATEST(0, "usageCount" - 1)',
				})
				.whereInIds(tagIds)
				.execute();
		}
	}

	private async adjustCountsOnPublishInTransaction(
		authorId: string,
		categoryId: string | undefined,
		tagIds: string[],
		manager: EntityManager,
	): Promise<void> {
		await manager
			.getRepository(User)
			.increment({ id: authorId }, 'postCount', 1);
		if (categoryId) {
			await manager
				.getRepository(Category)
				.increment({ id: categoryId }, 'postCount', 1);
		}
		if (tagIds.length) {
			await manager
				.getRepository(Tag)
				.increment({ id: In(tagIds) }, 'usageCount', 1);
		}
	}

	private async adjustCountsOnUnpublishInTransaction(
		authorId: string,
		categoryId: string | undefined,
		tagIds: string[],
		manager: EntityManager,
	): Promise<void> {
		await manager
			.getRepository(User)
			.createQueryBuilder()
			.update(User)
			.set({
				postCount: () => 'GREATEST(0, "postCount" - 1)',
			})
			.where('id = :id', { id: authorId })
			.execute();

		if (categoryId) {
			await manager
				.getRepository(Category)
				.createQueryBuilder()
				.update(Category)
				.set({
					postCount: () => 'GREATEST(0, "postCount" - 1)',
				})
				.where('id = :id', { id: categoryId })
				.execute();
		}

		if (tagIds.length) {
			await manager
				.getRepository(Tag)
				.createQueryBuilder()
				.update(Tag)
				.set({
					usageCount: () => 'GREATEST(0, "usageCount" - 1)',
				})
				.whereInIds(tagIds)
				.execute();
		}
	}
}
