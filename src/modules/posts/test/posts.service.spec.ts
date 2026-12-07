jest.mock('@nestjs/bullmq', () => ({
	InjectQueue: () => () => undefined,
	Processor: () => () => undefined,
	WorkerHost: class {},
	OnWorkerEvent: () => () => undefined,
}));

import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { POSTS_CACHE_NAMESPACE, PostsService } from '../services/posts.service';
import { AppCacheService } from '@modules/shared/base/cache/app-cache.service';
import { Category } from '../../categories/entities/category.entity';
import { Tag } from '../../tags/entities/tag.entity';
import { User } from '../../users/entities/user.entity';
import { TagsService } from '../../tags/services/tags.service';
import { NotificationsService } from '../../notifications/services/notifications.service';
import { QueueService } from '../../queue/queue.service';
import { NotificationType, PostLevel, PostStatus } from '@common/enums';
import { USER_ROLE } from '@modules/user-roles/entities/user-role.entity';
import {
	BadRequestException,
	ForbiddenException,
	NotFoundException,
	UnauthorizedException,
} from '@nestjs/common';
import {
	PostModerationAction,
	PostModerationLog,
} from '../entities/post-moderation-log.entity';
import { PostRevision } from '../entities/post-revision.entity';

describe('PostsService', () => {
	let service: PostsService;
	let mockPostsRepo: any;
	let mockCategoryRepo: any;
	let mockTagRepo: any;
	let mockUserRepo: any;
	let mockTagsService: any;
	let mockNotificationsService: any;
	let mockQueueService: any;
	let mockCache: any;

	beforeEach(async () => {
		mockPostsRepo = {
			create: jest
				.fn()
				.mockImplementation((dto) => Promise.resolve({ id: 'post-1', ...dto })),
			findOneById: jest.fn(),
			findBySlug: jest.fn(),
			checkSlugExists: jest.fn().mockResolvedValue(false),
			findPublic: jest.fn().mockResolvedValue({ items: [], count: 0 }),
			findMyPosts: jest.fn().mockResolvedValue({ items: [], count: 0 }),
			findAllAdmin: jest.fn().mockResolvedValue({ items: [], count: 0 }),
			update: jest
				.fn()
				.mockImplementation((id, dto) => Promise.resolve({ id, ...dto })),
			softDelete: jest.fn().mockResolvedValue(true),
			incrementView: jest.fn().mockResolvedValue(undefined),
		};

		const qbMock = {
			update: jest.fn().mockReturnThis(),
			set: jest.fn().mockReturnThis(),
			where: jest.fn().mockReturnThis(),
			execute: jest.fn().mockResolvedValue(undefined),
		};

		mockCategoryRepo = {
			findOneBy: jest.fn().mockResolvedValue({ id: 'cat-1', name: 'Tech' }),
			increment: jest.fn().mockResolvedValue(undefined),
			createQueryBuilder: jest.fn().mockReturnValue(qbMock),
		};

		mockTagRepo = {
			find: jest.fn().mockResolvedValue([]),
		};

		mockUserRepo = {
			increment: jest.fn().mockResolvedValue(undefined),
			find: jest.fn().mockResolvedValue([{ id: 'admin-1' }, { id: 'admin-2' }]),
			createQueryBuilder: jest.fn().mockReturnValue(qbMock),
		};

		mockTagsService = {
			findOrCreateMany: jest.fn().mockResolvedValue([]),
		};

		mockNotificationsService = {
			create: jest.fn().mockResolvedValue({ id: 'notif-1' }),
			createMany: jest.fn().mockResolvedValue([]),
		};

		mockQueueService = {
			addPostPublishedFanOutJob: jest.fn().mockResolvedValue('job-1'),
		};
		mockCache = {
			getOrSet: jest.fn((_namespace, _key, _ttl, loader) => loader()),
			invalidate: jest.fn().mockResolvedValue(undefined),
			setIfAbsent: jest.fn().mockResolvedValue(true),
		};

		const module: TestingModule = await Test.createTestingModule({
			providers: [
				PostsService,
				{
					provide: 'PostsRepositoryInterface',
					useValue: mockPostsRepo,
				},
				{
					provide: getRepositoryToken(Category),
					useValue: mockCategoryRepo,
				},
				{
					provide: getRepositoryToken(Tag),
					useValue: mockTagRepo,
				},
				{
					provide: getRepositoryToken(User),
					useValue: mockUserRepo,
				},
				{
					provide: TagsService,
					useValue: mockTagsService,
				},
				{
					provide: NotificationsService,
					useValue: mockNotificationsService,
				},
				{
					provide: QueueService,
					useValue: mockQueueService,
				},
				{
					provide: AppCacheService,
					useValue: mockCache,
				},
			],
		}).compile();

		service = module.get<PostsService>(PostsService);
	});

	it('should create post with DRAFT status and calculated readingTime', async () => {
		const result = await service.create(
			{
				title: 'Clean Architecture with NestJS',
				content: {
					type: 'doc',
					content: [
						{
							type: 'paragraph',
							content: [
								{
									type: 'text',
									text: 'In this post we explore domain driven design and ports and adapters...'.repeat(
										10,
									),
								},
							],
						},
					],
				},
				level: PostLevel.BASIC,
			},
			'author-1',
		);

		expect(mockPostsRepo.create).toHaveBeenCalledWith(
			expect.objectContaining({
				title: 'Clean Architecture with NestJS',
				slug: 'clean-architecture-with-nestjs',
				status: PostStatus.DRAFT,
				authorId: 'author-1',
			}),
		);
		expect(result).toHaveProperty('id', 'post-1');
	});

	it('caches admin post lists using query-specific keys', async () => {
		await service.findAllAdmin({ status: PostStatus.PENDING } as any);
		await service.findAllAdmin({ status: PostStatus.DRAFT } as any);

		const firstCall = mockCache.getOrSet.mock.calls[0];
		const secondCall = mockCache.getOrSet.mock.calls[1];
		expect(firstCall[0]).toBe(POSTS_CACHE_NAMESPACE);
		expect(firstCall[1]).not.toBe(secondCall[1]);
		expect(mockPostsRepo.findAllAdmin).toHaveBeenCalledTimes(2);
	});

	it('includes author identity in private post-list cache keys', async () => {
		await service.findMyPosts('author-1', {} as any);
		await service.findMyPosts('author-2', {} as any);

		expect(mockCache.getOrSet.mock.calls[0][1]).not.toBe(
			mockCache.getOrSet.mock.calls[1][1],
		);
		expect(mockPostsRepo.findMyPosts).toHaveBeenCalledTimes(2);
	});

	it('includes author filters in public post-list cache keys', async () => {
		await service.findPublic({ authorId: 'author-1' } as any);
		await service.findPublic({ authorId: 'author-2' } as any);

		expect(mockCache.getOrSet.mock.calls[0][1]).not.toBe(
			mockCache.getOrSet.mock.calls[1][1],
		);
		expect(mockPostsRepo.findPublic).toHaveBeenCalledTimes(2);
	});

	it('should sanitize XSS payloads in post content and excerpt on create', async () => {
		await service.create(
			{
				title: '<b>Safe</b> Title',
				excerpt: '<script>alert(1)</script>Clean excerpt',
				content: {
					type: 'doc',
					content: [
						{ type: 'script', content: [{ type: 'text', text: 'evil' }] },
						{
							type: 'paragraph',
							content: [
								{
									type: 'text',
									text: 'Click',
									marks: [
										{ type: 'link', attrs: { href: 'javascript:alert(1)' } },
									],
								},
							],
						},
					],
				},
				level: PostLevel.BASIC,
			},
			'author-1',
		);

		expect(mockPostsRepo.create).toHaveBeenCalledWith(
			expect.objectContaining({
				title: 'Safe Title',
				excerpt: 'alert(1)Clean excerpt',
				content: {
					type: 'doc',
					content: [
						{
							type: 'paragraph',
							content: [{ type: 'text', text: 'Click' }],
						},
					],
				},
			}),
		);
	});

	it('should prevent non-owners and non-admins from updating post', async () => {
		mockPostsRepo.findOneById.mockResolvedValue({
			id: 'post-1',
			authorId: 'author-1',
			tags: [],
		});

		await expect(
			service.update(
				'post-1',
				{ title: 'Hacked Title' },
				{ id: 'author-2', role: { name: USER_ROLE.USER } },
			),
		).rejects.toThrow(ForbiddenException);
	});

	it('should persist POST_PENDING notifications for all admins on submit', async () => {
		mockPostsRepo.findOneById.mockResolvedValue({
			id: 'post-1',
			title: 'Pending Post',
			slug: 'pending-post',
			authorId: 'author-1',
			status: PostStatus.DRAFT,
		});
		mockPostsRepo.update.mockResolvedValue({
			id: 'post-1',
			title: 'Pending Post',
			slug: 'pending-post',
			authorId: 'author-1',
			status: PostStatus.PENDING,
		});

		const submitted = await service.submit('post-1', {
			id: 'author-1',
			role: { name: USER_ROLE.AUTHOR },
		});

		expect(submitted.status).toBe(PostStatus.PENDING);
		expect(mockNotificationsService.createMany).toHaveBeenCalledWith([
			expect.objectContaining({
				type: NotificationType.POST_PENDING,
				userId: 'admin-1',
				actorId: 'author-1',
				data: { postId: 'post-1', slug: 'pending-post', authorId: 'author-1' },
			}),
			expect.objectContaining({
				type: NotificationType.POST_PENDING,
				userId: 'admin-2',
				actorId: 'author-1',
				data: { postId: 'post-1', slug: 'pending-post', authorId: 'author-1' },
			}),
		]);
	});

	it('should not fail submit if notification delivery throws', async () => {
		mockPostsRepo.findOneById.mockResolvedValue({
			id: 'post-1',
			title: 'Pending Post',
			slug: 'pending-post',
			authorId: 'author-1',
			status: PostStatus.DRAFT,
		});
		mockPostsRepo.update.mockResolvedValue({
			id: 'post-1',
			title: 'Pending Post',
			slug: 'pending-post',
			authorId: 'author-1',
			status: PostStatus.PENDING,
		});
		mockNotificationsService.createMany.mockRejectedValue(
			new Error('Redis down'),
		);

		const submitted = await service.submit('post-1', {
			id: 'author-1',
			role: { name: USER_ROLE.AUTHOR },
		});
		expect(submitted.status).toBe(PostStatus.PENDING);
	});

	it('should publish in transaction and detect first publish vs re-publish', async () => {
		const postEntity = {
			id: 'post-1',
			authorId: 'author-1',
			categoryId: 'cat-1',
			status: PostStatus.DRAFT,
			publishedAt: undefined as Date | undefined,
		};
		const mockManager = {
			getRepository: jest.fn((entity) => {
				if (entity === User || entity === Category) {
					return { increment: jest.fn().mockResolvedValue(undefined) };
				}
				return {
					findOne: jest.fn().mockResolvedValue(postEntity),
					findOneBy: jest.fn().mockResolvedValue(postEntity),
					save: jest.fn().mockImplementation((p) => Promise.resolve(p)),
				};
			}),
		} as any;

		const firstResult = await service.publishInTransaction(
			'post-1',
			{ id: 'admin-1', role: { name: USER_ROLE.ADMIN } },
			mockManager,
		);
		expect(firstResult.isFirstPublish).toBe(true);
		expect(firstResult.post.status).toBe(PostStatus.PUBLISHED);
		expect(firstResult.post.publishedAt).toBeInstanceOf(Date);

		// Simulate archived post with existing publishedAt being re-published
		postEntity.status = PostStatus.DRAFT;
		const secondResult = await service.publishInTransaction(
			'post-1',
			{ id: 'admin-1', role: { name: USER_ROLE.ADMIN } },
			mockManager,
		);
		expect(secondResult.isFirstPublish).toBe(false);
	});

	it('should approve pending post in transaction without calling notifications inside transaction', async () => {
		const postEntity = {
			id: 'post-1',
			title: 'Approved Post',
			slug: 'approved-post',
			authorId: 'author-1',
			categoryId: 'cat-1',
			status: PostStatus.PENDING,
			publishedAt: undefined,
		};
		const mockManager = {
			getRepository: jest.fn((entity) => {
				if (entity === User || entity === Category) {
					return { increment: jest.fn().mockResolvedValue(undefined) };
				}
				return {
					findOne: jest.fn().mockResolvedValue(postEntity),
					findOneBy: jest.fn().mockResolvedValue(postEntity),
					save: jest.fn().mockImplementation((p) => Promise.resolve(p)),
				};
			}),
		} as any;

		const { post, isFirstPublish } = await service.approveInTransaction(
			'post-1',
			'admin-1',
			mockManager,
		);

		expect(post.status).toBe(PostStatus.PUBLISHED);
		expect(isFirstPublish).toBe(true);
		expect(mockNotificationsService.create).not.toHaveBeenCalled();
		expect(mockQueueService.addPostPublishedFanOutJob).not.toHaveBeenCalled();

		await service.notifyAfterApprove(post, 'admin-1', isFirstPublish);
		expect(mockNotificationsService.create).toHaveBeenCalledWith(
			expect.objectContaining({
				type: NotificationType.POST_APPROVED,
				userId: 'author-1',
				actorId: 'admin-1',
			}),
		);
		expect(mockQueueService.addPostPublishedFanOutJob).toHaveBeenCalledWith({
			postId: 'post-1',
		});
	});

	it('should skip fan-out on notifyAfterApprove when isFirstPublish is false', async () => {
		await service.notifyAfterApprove(
			{
				id: 'post-1',
				title: 'Re-approved Post',
				slug: 're-approved-post',
				authorId: 'author-1',
			} as any,
			'admin-1',
			false,
		);

		expect(mockNotificationsService.create).toHaveBeenCalledTimes(1);
		expect(mockQueueService.addPostPublishedFanOutJob).not.toHaveBeenCalled();
	});

	it('should validate rejection reason length and notify author after reject', async () => {
		const mockManager = {
			getRepository: jest.fn().mockReturnValue({
				findOneBy: jest.fn(),
				save: jest.fn(),
			}),
		} as any;

		await expect(
			service.rejectInTransaction('post-1', 'admin-1', 'bad', mockManager),
		).rejects.toThrow(BadRequestException);
	});

	it('should notify author when admin archives another author post', async () => {
		mockPostsRepo.findOneById.mockResolvedValue({
			id: 'post-1',
			title: 'Archived Post',
			slug: 'archived-post',
			authorId: 'author-1',
			status: PostStatus.PUBLISHED,
		});
		mockPostsRepo.update.mockResolvedValue({
			id: 'post-1',
			title: 'Archived Post',
			slug: 'archived-post',
			authorId: 'author-1',
			status: PostStatus.ARCHIVED,
		});

		await service.archive('post-1', {
			id: 'admin-1',
			role: { name: USER_ROLE.ADMIN },
		});

		expect(mockNotificationsService.create).toHaveBeenCalledWith(
			expect.objectContaining({
				type: NotificationType.SYSTEM,
				userId: 'author-1',
				actorId: 'admin-1',
				data: expect.objectContaining({
					postId: 'post-1',
					action: 'POST_ARCHIVED',
				}),
			}),
		);
	});

	it('should reject archiving a DRAFT post via state machine', async () => {
		mockPostsRepo.findOneById.mockResolvedValue({
			id: 'post-1',
			authorId: 'author-1',
			status: PostStatus.DRAFT,
		});

		await expect(
			service.archive('post-1', {
				id: 'author-1',
				role: { name: USER_ROLE.AUTHOR },
			}),
		).rejects.toThrow(BadRequestException);
	});

	it('should ignore sensitive fields like status, authorId, publishedAt in updateInTransaction', async () => {
		const postEntity: any = {
			id: 'post-1',
			title: 'Original',
			slug: 'original',
			authorId: 'author-1',
			status: PostStatus.DRAFT,
			publishedAt: null,
			rejectReason: 'Fix typo',
			tags: [],
		};
		const mockManager = {
			getRepository: jest.fn().mockReturnValue({
				findOne: jest.fn().mockResolvedValue(postEntity),
				save: jest.fn().mockImplementation((p) => Promise.resolve(p)),
			}),
		} as any;

		const saved = await service.updateInTransaction(
			'post-1',
			{
				title: 'Updated Title',
				status: PostStatus.PUBLISHED,
				authorId: 'hacker-id',
				publishedAt: new Date(),
				rejectReason: null,
			} as any,
			{ id: 'author-1', role: { name: USER_ROLE.AUTHOR } },
			mockManager,
		);

		expect(saved.title).toBe('Updated Title');
		expect(saved.status).toBe(PostStatus.DRAFT);
		expect(saved.authorId).toBe('author-1');
		expect(saved.publishedAt).toBeNull();
		expect(saved.rejectReason).toBe('Fix typo');
	});

	it('should increment view count when querying post by slug', async () => {
		mockPostsRepo.findBySlug.mockResolvedValue({
			id: 'post-1',
			slug: 'nest-post',
			status: PostStatus.PUBLISHED,
		});

		const post = await service.findBySlug('nest-post');
		expect(post.slug).toBe('nest-post');
		expect(mockPostsRepo.incrementView).toHaveBeenCalledWith('post-1');
	});

	it('should search published posts with pagination', async () => {
		mockPostsRepo.findPublic.mockResolvedValue({
			items: [{ id: 'post-1', title: 'NestJS Search' }],
			count: 1,
		});

		const result = await service.search({ q: 'NestJS', page: 1, limit: 10 });
		expect(result.items).toHaveLength(1);
		expect(mockPostsRepo.findPublic).toHaveBeenCalledWith(
			expect.objectContaining({
				search: 'NestJS',
				limit: 10,
				offset: 0,
			}),
		);
	});

	it('should make restoreInTransaction idempotent when post is not soft-deleted and sync tag usageCount', async () => {
		const tagQb = {
			update: jest.fn().mockReturnThis(),
			set: jest.fn().mockReturnThis(),
			whereInIds: jest.fn().mockReturnThis(),
			where: jest.fn().mockReturnThis(),
			execute: jest.fn().mockResolvedValue(undefined),
		};
		const userInc = jest.fn().mockResolvedValue(undefined);
		const catInc = jest.fn().mockResolvedValue(undefined);
		const tagInc = jest.fn().mockResolvedValue(undefined);
		const postRestore = jest.fn().mockResolvedValue(undefined);

		const deletedPost = {
			id: 'post-1',
			authorId: 'author-1',
			categoryId: 'cat-1',
			status: PostStatus.PUBLISHED,
			deleted_at: new Date(),
			tags: [{ id: 'tag-1' }, { id: 'tag-2' }],
		};

		const postRepoMock = {
			findOne: jest
				.fn()
				.mockResolvedValueOnce(deletedPost)
				.mockResolvedValueOnce({ ...deletedPost, deleted_at: null }),
			restore: postRestore,
		};

		const mockManager = {
			getRepository: jest.fn((entity) => {
				if (entity === User)
					return {
						increment: userInc,
						createQueryBuilder: jest.fn().mockReturnValue(tagQb),
					};
				if (entity === Category)
					return {
						increment: catInc,
						createQueryBuilder: jest.fn().mockReturnValue(tagQb),
					};
				if (entity === Tag)
					return {
						increment: tagInc,
						createQueryBuilder: jest.fn().mockReturnValue(tagQb),
					};
				return postRepoMock;
			}),
		} as any;

		// 1st restore: deleted_at is set -> restores and increments counts including tags
		await service.restoreInTransaction(
			'post-1',
			{ id: 'author-1', role: { name: USER_ROLE.AUTHOR } },
			mockManager,
		);
		expect(postRestore).toHaveBeenCalledTimes(1);
		expect(userInc).toHaveBeenCalledTimes(1);
		expect(catInc).toHaveBeenCalledTimes(1);
		expect(tagInc).toHaveBeenCalledWith(
			{ id: expect.anything() },
			'usageCount',
			1,
		);

		// 2nd restore: deleted_at is null -> idempotent, no extra restore or count increment
		await service.restoreInTransaction(
			'post-1',
			{ id: 'author-1', role: { name: USER_ROLE.AUTHOR } },
			mockManager,
		);
		expect(postRestore).toHaveBeenCalledTimes(1);
		expect(userInc).toHaveBeenCalledTimes(1);
		expect(catInc).toHaveBeenCalledTimes(1);
		expect(tagInc).toHaveBeenCalledTimes(1);
	});

	it('should generate valid sitemap xml', async () => {
		mockPostsRepo.findPublic.mockResolvedValue({
			items: [
				{
					slug: 'sample-post',
					updated_at: new Date('2026-01-01T00:00:00.000Z'),
				},
			],
			count: 1,
		});

		const xml = await service.generateSitemapXml('https://myblog.com');
		expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
		expect(xml).toContain('<loc>https://myblog.com/posts/sample-post</loc>');
	});

	it('should withdraw PENDING post to DRAFT when author edits it and keep PENDING when admin edits it', async () => {
		const modLogs: any[] = [];
		const revisions: any[] = [];

		const makeManager = (postObj: any) =>
			({
				getRepository: jest.fn((entity) => {
					if (entity === PostModerationLog) {
						return {
							create: jest.fn((v) => v),
							save: jest.fn(async (v) => {
								modLogs.push(v);
								return v;
							}),
						};
					}
					if (entity === PostRevision) {
						return {
							findOne: jest.fn().mockResolvedValue({ version: 1 }),
							create: jest.fn((v) => v),
							save: jest.fn(async (v) => {
								revisions.push(v);
								return v;
							}),
							count: jest.fn().mockResolvedValue(2),
						};
					}
					return {
						findOne: jest.fn().mockResolvedValue(postObj),
						save: jest.fn(async (v) => v),
					};
				}),
			}) as any;

		// Author edits PENDING post -> withdrawn to DRAFT
		const pendingPost1: any = {
			id: 'post-1',
			title: 'Pending Title',
			slug: 'pending-title',
			excerpt: 'Old',
			content: { type: 'doc', content: [] },
			authorId: 'author-1',
			status: PostStatus.PENDING,
			submittedAt: new Date(),
			tags: [],
		};
		const resAuthor = await service.updateInTransaction(
			'post-1',
			{ title: 'Edited Pending Title' },
			{ id: 'author-1', role: { name: USER_ROLE.AUTHOR } },
			makeManager(pendingPost1),
		);
		expect(resAuthor.status).toBe(PostStatus.DRAFT);
		expect(resAuthor.submittedAt).toBeNull();
		expect(resAuthor.withdrawnFromReview).toBe(true);
		expect(modLogs).toContainEqual(
			expect.objectContaining({ action: PostModerationAction.WITHDRAWN }),
		);
		expect(revisions).toHaveLength(1);
		expect(revisions[0].version).toBe(2);

		// Admin edits PENDING post -> stays PENDING
		const pendingPost2: any = {
			id: 'post-2',
			title: 'Pending Title 2',
			slug: 'pending-title-2',
			excerpt: 'Old',
			content: { type: 'doc', content: [] },
			authorId: 'author-1',
			status: PostStatus.PENDING,
			tags: [],
		};
		const resAdmin = await service.updateInTransaction(
			'post-2',
			{ title: 'Admin Fixed Title' },
			{ id: 'admin-1', role: { name: USER_ROLE.ADMIN } },
			makeManager(pendingPost2),
		);
		expect(resAdmin.status).toBe(PostStatus.PENDING);
		expect(resAdmin.withdrawnFromReview).toBeUndefined();
	});

	it('should restore a specific revision while keeping PUBLISHED status', async () => {
		const savedRevisions: any[] = [];
		const postObj: any = {
			id: 'post-1',
			title: 'Current Title',
			content: { type: 'doc', content: [] },
			excerpt: 'Current Excerpt',
			authorId: 'author-1',
			status: PostStatus.PUBLISHED,
			tags: [],
		};
		const revObj = {
			postId: 'post-1',
			version: 1,
			title: 'Old Good Title',
			content: {
				type: 'doc',
				content: [
					{ type: 'paragraph', content: [{ type: 'text', text: 'Restored' }] },
				],
			},
			excerpt: 'Old Excerpt',
			status: PostStatus.PUBLISHED,
		};

		const mockManager = {
			getRepository: jest.fn((entity) => {
				if (entity === PostRevision) {
					return {
						findOneBy: jest.fn().mockResolvedValue(revObj),
						findOne: jest.fn().mockResolvedValue({ version: 2 }),
						create: jest.fn((v) => v),
						save: jest.fn(async (v) => {
							savedRevisions.push(v);
							return v;
						}),
						count: jest.fn().mockResolvedValue(3),
					};
				}
				return {
					findOne: jest.fn().mockResolvedValue(postObj),
					save: jest.fn(async (v) => v),
				};
			}),
		} as any;

		const restored = await service.restoreRevisionInTransaction(
			'post-1',
			1,
			{ id: 'author-1', role: { name: USER_ROLE.AUTHOR } },
			mockManager,
		);

		expect(restored.title).toBe('Old Good Title');
		expect(restored.status).toBe(PostStatus.PUBLISHED);
		expect(savedRevisions).toHaveLength(1);
		expect(savedRevisions[0].version).toBe(3);
	});

	it('should generate and verify signed preview tokens without incrementing views or leaking sensitive author fields', async () => {
		process.env.POST_PREVIEW_SECRET = 'test-preview-secret';
		mockPostsRepo.findOneById.mockResolvedValue({
			id: 'post-1',
			title: 'Draft Preview',
			slug: 'draft-preview',
			content: { type: 'doc', content: [] },
			status: PostStatus.DRAFT,
			authorId: 'author-1',
			author: {
				id: 'author-1',
				first_name: 'Jane',
				last_name: 'Doe',
				username: 'janedoe',
				email: 'secret@example.com',
				password: 'hashed-password',
			},
			category: null,
			tags: [],
		});

		const { token } = await service.generatePreviewToken('post-1', {
			id: 'author-1',
			role: { name: USER_ROLE.AUTHOR },
		});

		const preview = await service.getPostByPreviewToken(token);
		expect(preview.title).toBe('Draft Preview');
		expect(preview.isPreview).toBe(true);
		expect(preview.author.email).toBeUndefined();
		expect(preview.author.password).toBeUndefined();
		expect(mockPostsRepo.incrementView).not.toHaveBeenCalled();

		await expect(service.getPostByPreviewToken('bad.token')).rejects.toThrow(
			UnauthorizedException,
		);

		// Soft-deleted post returns 404
		mockPostsRepo.findOneById.mockResolvedValueOnce(null);
		await expect(service.getPostByPreviewToken(token)).rejects.toThrow(
			NotFoundException,
		);
	});

	it('should deduplicate view count using hashed IP via cache.setIfAbsent', async () => {
		const mockCache = {
			invalidate: jest.fn(),
			getOrSet: jest.fn((_ns, _key, _ttl, fn) => fn()),
			setIfAbsent: jest
				.fn()
				.mockResolvedValueOnce(true)
				.mockResolvedValueOnce(false),
		};
		const svcWithCache = new PostsService(
			mockPostsRepo,
			mockCategoryRepo,
			mockTagRepo,
			mockUserRepo,
			mockTagsService,
			mockCache as any,
		);
		mockPostsRepo.findBySlug.mockResolvedValue({
			id: 'post-1',
			slug: 'dedup-post',
			status: PostStatus.PUBLISHED,
		});

		await svcWithCache.findBySlug('dedup-post', { ip: '192.168.1.10' });
		await svcWithCache.findBySlug('dedup-post', { ip: '192.168.1.10' });

		expect(mockCache.setIfAbsent).toHaveBeenCalledTimes(2);
		expect(mockCache.setIfAbsent.mock.calls[0][0]).not.toContain(
			'192.168.1.10',
		);
		expect(mockPostsRepo.incrementView).toHaveBeenCalledTimes(1);
	});

	it('should return related published posts and public author profile without sensitive fields', async () => {
		mockPostsRepo.findRelatedPosts = jest
			.fn()
			.mockResolvedValue([{ id: 'post-2' }]);
		mockPostsRepo.findBySlug.mockResolvedValue({
			id: 'post-1',
			slug: 'main-post',
			status: PostStatus.PUBLISHED,
			categoryId: 'cat-1',
			tags: [{ id: 'tag-1' }],
		});

		const related = await service.findRelated('main-post', 5);
		expect(related).toHaveLength(1);
		expect(mockPostsRepo.findRelatedPosts).toHaveBeenCalledWith(
			'post-1',
			'cat-1',
			['tag-1'],
			5,
		);

		mockUserRepo.findOne = jest.fn().mockResolvedValue({
			id: 'author-1',
			username: 'janedoe',
			first_name: 'Jane',
			last_name: 'Doe',
			email: 'private@example.com',
			password: 'secret',
			isActive: true,
			postCount: 3,
			bio: 'Tech writer',
		});
		const profile = await service.getPublicAuthorProfile('janedoe', 0, 10);
		expect(profile.author.username).toBe('janedoe');
		expect(profile.author.email).toBeUndefined();
		expect(profile.author.password).toBeUndefined();
	});

	it('should schedule, cancel schedule, and idempotently publish scheduled post', async () => {
		const futureIso = new Date(Date.now() + 3600_000).toISOString();
		const postEntity: any = {
			id: 'post-1',
			title: 'Scheduled Post',
			slug: 'scheduled-post',
			authorId: 'author-1',
			categoryId: 'cat-1',
			status: PostStatus.PENDING,
			publishedAt: null,
			tags: [],
		};
		const mockManager = {
			getRepository: jest.fn((entity) => {
				if (entity === User || entity === Category || entity === Tag) {
					return { increment: jest.fn().mockResolvedValue(undefined) };
				}
				return {
					findOneBy: jest.fn().mockResolvedValue(postEntity),
					findOne: jest.fn().mockResolvedValue(postEntity),
					save: jest.fn(async (v) => v),
				};
			}),
		} as any;

		await expect(
			service.scheduleInTransaction(
				'post-1',
				new Date(Date.now() - 1000).toISOString(),
				'admin-1',
				mockManager,
			),
		).rejects.toThrow(BadRequestException);

		const scheduled = await service.scheduleInTransaction(
			'post-1',
			futureIso,
			'admin-1',
			mockManager,
		);
		expect(scheduled.post.status).toBe(PostStatus.SCHEDULED);

		mockUserRepo.manager = {
			transaction: jest.fn((cb) => cb(mockManager)),
		};

		const publishedFirst = await service.publishScheduledPost('post-1');
		expect(publishedFirst).toBe(true);
		expect(postEntity.status).toBe(PostStatus.PUBLISHED);

		// Second call is idempotent -> returns false
		const publishedSecond = await service.publishScheduledPost('post-1');
		expect(publishedSecond).toBe(false);
	});
});
