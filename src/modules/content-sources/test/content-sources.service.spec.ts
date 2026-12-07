jest.mock('@nestjs/bullmq', () => ({
	InjectQueue: () => () => undefined,
}));

import { ContentSourcesService } from '../content-sources.service';
import {
	ContentSourceProvider,
	ExternalArticleStatus,
	ExternalArticleDetails,
	ExternalArticlePreview,
} from '../content-source.types';

describe('ContentSourcesService', () => {
	let service: ContentSourcesService;
	let sourceRepository: any;
	let articleRepository: any;
	let transactionalArticleRepository: any;
	let queue: any;
	let vibloAdapter: any;
	let adapterRegistry: any;
	let dataSource: any;
	let postsService: any;

	beforeEach(() => {
		sourceRepository = {
			find: jest.fn().mockResolvedValue([]),
			create: jest.fn((source) => source),
			save: jest.fn(async (source) => ({
				id: source.id || 'source-1',
				...source,
			})),
			findOneBy: jest.fn(),
		};
		articleRepository = {
			upsert: jest.fn().mockResolvedValue(undefined),
			findOneBy: jest.fn(),
		};
		queue = {
			upsertJobScheduler: jest.fn().mockResolvedValue(undefined),
			removeJobScheduler: jest.fn().mockResolvedValue(true),
			add: jest.fn().mockResolvedValue({ id: 'job-1' }),
			getJob: jest.fn(),
		};
		vibloAdapter = {
			searchArticles: jest.fn(),
			fetchArticle: jest.fn(),
		};
		adapterRegistry = {
			get: jest.fn().mockReturnValue(vibloAdapter),
		};
		transactionalArticleRepository = {
			upsert: jest.fn().mockResolvedValue(undefined),
			findOne: jest.fn(),
			save: jest.fn((article) => Promise.resolve(article)),
		};
		const manager = {
			getRepository: jest.fn(() => transactionalArticleRepository),
		};
		dataSource = {
			transaction: jest.fn((callback) => callback(manager)),
		};
		postsService = {
			createInTransaction: jest.fn().mockResolvedValue({ id: 'post-1' }),
		};
		service = new ContentSourcesService(
			sourceRepository,
			articleRepository,
			queue,
			adapterRegistry,
			dataSource,
			postsService,
		);
	});

	it('registers a BullMQ scheduler for an enabled source with a cron pattern', async () => {
		await service.createSource({
			name: 'Viblo newest',
			provider: ContentSourceProvider.VIBLO,
			cronPattern: '0 */6 * * *',
		});

		expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
			'content-source:source-1',
			{ pattern: '0 */6 * * *' },
			expect.objectContaining({
				name: 'refresh-content-source',
				data: { sourceId: 'source-1' },
			}),
		);
	});

	it('refreshes only article metadata and does not import content automatically', async () => {
		const source = {
			id: 'source-1',
			provider: ContentSourceProvider.VIBLO,
			enabled: true,
			filters: { q: 'redis' },
		};
		const preview: ExternalArticlePreview = {
			externalId: '13VM9B15VY7',
			articleUrl: 'https://viblo.asia/p/redis-13VM9B15VY7',
			title: 'Redis article',
			authorName: 'Author',
			description: 'Summary',
			publishedAt: new Date('2026-12-03T10:00:00Z'),
			tags: [],
			coverImage: null,
		};
		sourceRepository.findOneBy.mockResolvedValue(source);
		vibloAdapter.searchArticles.mockResolvedValue({
			items: [preview],
			total: 1,
		});

		const count = await service.refreshSource(source.id);

		expect(count).toBe(1);
		expect(vibloAdapter.searchArticles).toHaveBeenCalledWith({
			q: 'redis',
			offset: 0,
			limit: 40,
		});
		expect(articleRepository.upsert).toHaveBeenCalledWith(
			[
				expect.objectContaining({
					externalId: preview.externalId,
				}),
			],
			{ conflictPaths: ['provider', 'externalId'] },
		);
		expect(articleRepository.upsert.mock.calls[0][0][0]).not.toHaveProperty(
			'content',
		);
		expect(articleRepository.upsert.mock.calls[0][0][0]).not.toHaveProperty(
			'status',
		);
		expect(articleRepository.upsert.mock.calls[0][0][0]).not.toHaveProperty(
			'tags',
		);
		expect(articleRepository.upsert.mock.calls[0][0][0]).not.toHaveProperty(
			'coverImage',
		);
		expect(articleRepository.upsert.mock.calls[0][0][0].provider).toBe(
			ContentSourceProvider.VIBLO,
		);
	});

	it('fetches full content only from the explicit selected-article import action', async () => {
		const details: ExternalArticleDetails = {
			externalId: '13VM9B15VY7',
			articleUrl: 'https://viblo.asia/p/redis-13VM9B15VY7',
			title: 'Redis article',
			authorName: 'Author',
			description: 'Summary',
			publishedAt: new Date('2026-12-03T10:00:00Z'),
			tags: [],
			coverImage: null,
			content: { type: 'doc', content: [] },
		};
		const savedArticle = {
			id: 'article-1',
			provider: ContentSourceProvider.VIBLO,
			externalId: details.externalId,
			status: ExternalArticleStatus.IMPORTED,
			content: details.content,
		};
		transactionalArticleRepository.findOne.mockResolvedValue(savedArticle);
		vibloAdapter.fetchArticle.mockResolvedValue(details);

		const result = await service.importSelectedVibloArticle({
			externalId: details.externalId,
			articleUrl: details.articleUrl,
		});

		expect(vibloAdapter.fetchArticle).toHaveBeenCalledWith(
			details.externalId,
			details.articleUrl,
		);
		expect(transactionalArticleRepository.upsert.mock.calls[0][0]).toEqual(
			expect.objectContaining({
				content: details.content,
			}),
		);
		expect(
			transactionalArticleRepository.upsert.mock.calls[0][0],
		).not.toHaveProperty('status');
		expect(savedArticle.status).toBe(ExternalArticleStatus.IMPORTED);
		expect(transactionalArticleRepository.save).toHaveBeenCalledWith(
			savedArticle,
		);
		expect(result).toBe(savedArticle);
	});

	it('does not re-import an article that already created a local draft', async () => {
		const article = {
			id: 'article-1',
			status: ExternalArticleStatus.DRAFT_CREATED,
		};
		const details: ExternalArticleDetails = {
			externalId: '13VM9B15VY7',
			articleUrl: 'https://viblo.asia/p/redis-13VM9B15VY7',
			title: 'Redis article',
			authorName: '',
			description: '',
			publishedAt: null,
			tags: [],
			coverImage: null,
			content: { type: 'doc', content: [] },
		};
		vibloAdapter.fetchArticle.mockResolvedValue(details);
		transactionalArticleRepository.findOne.mockResolvedValue(article);

		await expect(
			service.importSelectedVibloArticle({
				externalId: details.externalId,
				articleUrl: details.articleUrl,
			}),
		).rejects.toThrow('already been converted to a draft');

		expect(article.status).toBe(ExternalArticleStatus.DRAFT_CREATED);
		expect(transactionalArticleRepository.save).not.toHaveBeenCalled();
	});

	it('creates a local draft with source attribution only from an imported article', async () => {
		const article = {
			id: 'article-1',
			title: 'Imported article title',
			description: 'Summary',
			articleUrl: 'https://viblo.asia/p/redis-13VM9B15VY7',
			tags: ['Redis'],
			coverImage: null,
			content: {
				type: 'doc',
				content: [
					{
						type: 'paragraph',
						content: [{ type: 'text', text: 'Article body' }],
					},
				],
			},
			status: ExternalArticleStatus.IMPORTED,
			postId: null,
		};
		transactionalArticleRepository.findOne.mockResolvedValue(article);

		const post = await service.createDraftFromArticle(article.id, 'admin-1');

		expect(post).toEqual({ id: 'post-1' });
		expect(postsService.createInTransaction).toHaveBeenCalledWith(
			expect.objectContaining({
				title: article.title,
				tagNames: article.tags,
				content: expect.objectContaining({
					content: expect.arrayContaining([
						expect.objectContaining({
							type: 'paragraph',
							content: expect.arrayContaining([
								expect.objectContaining({ text: article.articleUrl }),
							]),
						}),
					]),
				}),
			}),
			'admin-1',
			expect.any(Object),
		);
		expect(article.status).toBe(ExternalArticleStatus.DRAFT_CREATED);
		expect(article.postId).toBe('post-1');
		expect(transactionalArticleRepository.save).toHaveBeenCalledWith(article);
	});
});
