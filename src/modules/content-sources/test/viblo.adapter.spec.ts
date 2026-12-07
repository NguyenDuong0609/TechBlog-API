import { ConfigService } from '@nestjs/config';
import { VibloAdapter } from '../adapters/viblo.adapter';

const ARTICLE_ID = '13VM9B15VY7';
const ARTICLE_URL = `https://viblo.asia/p/redis-on-nestjs-${ARTICLE_ID}`;

describe('VibloAdapter', () => {
	let adapter: VibloAdapter;
	let fetchSpy: jest.SpyInstance;

	beforeEach(() => {
		adapter = new VibloAdapter();
		fetchSpy = jest.spyOn(global, 'fetch');
	});

	afterEach(() => {
		fetchSpy.mockRestore();
	});

	it('uses the public RSS feed for unfiltered refreshes', async () => {
		fetchSpy.mockResolvedValue(
			new Response(
				`<?xml version="1.0"?>
				<rss><channel><item>
					<title><![CDATA[Redis Cache in NestJS]]></title>
					<link>${ARTICLE_URL}</link>
					<description><![CDATA[Cache performance notes]]></description>
					<dc:creator xmlns:dc="http://purl.org/dc/elements/1.1/">Author One</dc:creator>
					<pubDate>Thu, 03 Dec 2026 10:00:00 GMT</pubDate>
				</item><item>
					<title>Unrelated article</title>
					<link>https://viblo.asia/p/unrelated-${ARTICLE_ID}</link>
					<description>Other content</description>
					<dc:creator xmlns:dc="http://purl.org/dc/elements/1.1/">Author Two</dc:creator>
				</item></channel></rss>`,
				{ status: 200 },
			),
		);

		const result = await adapter.searchArticles({ limit: 5 });

		expect(result.total).toBe(2);
		expect(result.items[0]).toMatchObject({
			externalId: ARTICLE_ID,
			title: 'Redis Cache in NestJS',
			authorName: 'Author One',
		});
	});

	it('searches Google-indexed Viblo posts and maps the results for preview', async () => {
		adapter = new VibloAdapter(undefined, createGoogleConfig());
		fetchSpy.mockResolvedValue(
			new Response(
				JSON.stringify({
					items: [
						{
							title: 'Infrastructure guide',
							link: `${ARTICLE_URL}?utm_source=google`,
							snippet: 'A practical guide to container infrastructure.',
							pagemap: {
								metatags: [
									{
										'og:description': 'Indexed article description',
										'og:image': 'https://images.viblo.asia/cover.png',
										'article:author': 'Author One',
										'article:published_time': '2026-12-03T10:00:00Z',
										'article:tag': 'Kubernetes, DevOps',
									},
								],
							},
						},
					],
					searchInformation: { totalResults: '1' },
				}),
				{ status: 200, headers: { 'content-type': 'application/json' } },
			),
		);

		const result = await adapter.searchArticles({
			q: 'kubernetes',
			limit: 20,
		});

		expect(result.total).toBe(1);
		expect(result.items).toEqual([
			{
				externalId: ARTICLE_ID,
				articleUrl: ARTICLE_URL,
				title: 'Infrastructure guide',
				authorName: 'Author One',
				description: 'A practical guide to container infrastructure.',
				publishedAt: new Date('2026-12-03T10:00:00Z'),
				tags: ['Kubernetes', 'DevOps'],
				coverImage: 'https://images.viblo.asia/cover.png',
			},
		]);

		const requestUrl = new URL(String(fetchSpy.mock.calls[0][0]));
		expect(requestUrl.origin).toBe('https://www.googleapis.com');
		expect(requestUrl.pathname).toBe('/customsearch/v1');
		expect(requestUrl.searchParams.get('q')).toBe(
			'site:viblo.asia/p kubernetes',
		);
		expect(requestUrl.searchParams.get('num')).toBe('10');
	});

	it('fetches multiple Google pages when the requested result limit exceeds ten', async () => {
		adapter = new VibloAdapter(undefined, createGoogleConfig());
		const page = (start: number) => ({
			items: Array.from({ length: 10 }, (_, index) => ({
				title: `Result ${start + index}`,
				link: `https://viblo.asia/p/result-${start + index}-${ARTICLE_ID}`,
				snippet: 'Kubernetes result',
			})),
			searchInformation: { totalResults: '20' },
		});
		fetchSpy
			.mockResolvedValueOnce(
				new Response(JSON.stringify(page(1)), { status: 200 }),
			)
			.mockResolvedValueOnce(
				new Response(JSON.stringify(page(11)), { status: 200 }),
			);

		const result = await adapter.searchArticles({
			q: 'kubernetes',
			limit: 20,
		});

		expect(result.items).toHaveLength(20);
		expect(fetchSpy).toHaveBeenCalledTimes(2);
		expect(
			new URL(String(fetchSpy.mock.calls[0][0])).searchParams.get('start'),
		).toBe('1');
		expect(
			new URL(String(fetchSpy.mock.calls[1][0])).searchParams.get('start'),
		).toBe('11');
	});

	it('requires Google search credentials instead of falling back to RSS', async () => {
		await expect(adapter.searchArticles({ q: 'kubernetes' })).rejects.toThrow(
			'Google Programmable Search is not configured',
		);
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it('extracts and sanitizes article content only when the selected page is fetched', async () => {
		fetchSpy.mockResolvedValue(
			new Response(
				`<!doctype html>
				<html><head>
					<meta property="og:title" content="Redis Article">
					<meta name="description" content="A short summary">
					<meta name="article:published_time" content="2026-12-03T10:00:00Z">
					<meta name="article:tag" content="Redis, NestJS">
					<meta property="og:image" content="https://images.viblo.asia/cover.png">
				</head><body>
					<div class="post-author__name">Author One</div>
					<div class="article-content__body"><div class="md-contents">
						<p>Intro text</p><h2>Section</h2>
						<script>alert(1)</script><p>Safe text</p>
						<pre><code class="language-ts">const safe = true;</code></pre>
					</div></div>
				</body></html>`,
				{ status: 200 },
			),
		);

		const article = await adapter.fetchArticle(ARTICLE_ID, ARTICLE_URL);

		expect(article.title).toBe('Redis Article');
		expect(article.authorName).toBe('Author One');
		expect(article.tags).toEqual(['Redis', 'NestJS']);
		expect(article.content.content).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ type: 'paragraph' }),
				expect.objectContaining({ type: 'heading' }),
				expect.objectContaining({ type: 'codeBlock' }),
			]),
		);
		expect(JSON.stringify(article.content)).not.toContain('alert(1)');
		expect(fetchSpy).toHaveBeenCalledTimes(1);
	});

	it('rejects non-Viblo URLs before making a network request', async () => {
		await expect(
			adapter.fetchArticle(
				ARTICLE_ID,
				'https://example.com/p/redis-on-nestjs-13VM9B15VY7',
			),
		).rejects.toThrow('Only canonical HTTPS Viblo article URLs are supported');
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it('stops reading an article response once it exceeds the size limit', async () => {
		fetchSpy.mockResolvedValue(
			new Response(new Uint8Array(2_000_001), { status: 200 }),
		);

		await expect(adapter.fetchArticle(ARTICLE_ID, ARTICLE_URL)).rejects.toThrow(
			'Viblo article exceeds the import size limit',
		);
	});
});

function createGoogleConfig(): ConfigService {
	return {
		get: jest.fn((key: string) => {
			if (key === 'GOOGLE_CUSTOM_SEARCH_API_KEY') return 'test-api-key';
			if (key === 'GOOGLE_CUSTOM_SEARCH_ENGINE_ID') return 'test-engine-id';
			return undefined;
		}),
	} as unknown as ConfigService;
}
