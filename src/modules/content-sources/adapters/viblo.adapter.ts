import {
	BadGatewayException,
	BadRequestException,
	Injectable,
	Optional,
	ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { load, type CheerioAPI } from 'cheerio';
import { AppCacheService } from '@modules/shared/base/cache/app-cache.service';
import { AppCacheKeyBuilder } from '@modules/shared/base/cache/app-cache-key.builder';
import {
	ContentSourceAdapter,
	ExternalArticleDetails,
	ExternalArticlePreview,
	SourceArticleSearchOptions,
} from '../content-source.types';
import { sanitizeTipTapDoc } from '@common/utils';

const VIBLO_RSS_URL = 'https://viblo.asia/rss';
const GOOGLE_SEARCH_URL = 'https://www.googleapis.com/customsearch/v1';
const RSS_CACHE_NAMESPACE = 'content-source:viblo-rss';
const GOOGLE_SEARCH_CACHE_NAMESPACE = 'content-source:viblo-google-search';
const RSS_CACHE_TTL_MS = 60_000;
const GOOGLE_SEARCH_CACHE_TTL_MS = 60_000;
const MAX_RSS_SIZE_BYTES = 1_000_000;
const MAX_SEARCH_SIZE_BYTES = 1_000_000;
const MAX_ARTICLE_SIZE_BYTES = 2_000_000;
const REQUEST_TIMEOUT_MS = 10_000;
const GOOGLE_SEARCH_PAGE_SIZE = 10;
const GOOGLE_SEARCH_MAX_RESULTS = 100;

type GoogleSearchItem = {
	link?: unknown;
	title?: unknown;
	snippet?: unknown;
	pagemap?: unknown;
};

type GoogleSearchPage = {
	items: GoogleSearchItem[];
	total: number;
};

type TipTapNode = {
	type: string;
	attrs?: Record<string, unknown>;
	content?: TipTapNode[];
	text?: string;
};

type CheerioSelection = ReturnType<CheerioAPI>;

async function readLimitedResponseText(
	response: Response,
	maxBytes: number,
	sizeLimitMessage: string,
): Promise<string> {
	const contentLength = response.headers.get('content-length');
	if (contentLength !== null && Number(contentLength) > maxBytes) {
		throw new BadGatewayException(sizeLimitMessage);
	}

	const reader = response.body?.getReader();
	if (!reader) return '';

	const chunks: Uint8Array[] = [];
	let totalBytes = 0;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			totalBytes += value.byteLength;
			if (totalBytes > maxBytes) {
				await reader.cancel();
				throw new BadGatewayException(sizeLimitMessage);
			}
			chunks.push(value);
		}
	} finally {
		reader.releaseLock();
	}

	const content = new Uint8Array(totalBytes);
	let offset = 0;
	for (const chunk of chunks) {
		content.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return new TextDecoder().decode(content);
}

@Injectable()
export class VibloAdapter implements ContentSourceAdapter {
	constructor(
		@Optional() private readonly cache?: AppCacheService,
		@Optional() private readonly configService?: ConfigService,
	) {}

	async searchArticles(
		filters: SourceArticleSearchOptions = {},
	): Promise<{ items: ExternalArticlePreview[]; total: number }> {
		if (this.hasSearchFilters(filters)) {
			return this.searchGoogleArticles(filters);
		}

		return this.searchNewestRssArticles(filters);
	}

	private async searchNewestRssArticles(
		filters: SourceArticleSearchOptions,
	): Promise<{ items: ExternalArticlePreview[]; total: number }> {
		const feed = this.cache
			? await this.cache.getOrSet(
					RSS_CACHE_NAMESPACE,
					AppCacheKeyBuilder.build({ feed: 'newest' }),
					RSS_CACHE_TTL_MS,
					() => this.fetchNewestFeed(),
				)
			: await this.fetchNewestFeed();

		const query = normalizeSearchTerm(filters.q);
		const author = normalizeSearchTerm(filters.author);
		const after = filters.publishedAfter
			? new Date(filters.publishedAfter).getTime()
			: undefined;
		const before = filters.publishedBefore
			? new Date(filters.publishedBefore).getTime()
			: undefined;

		const matching = feed.filter((article) => {
			const haystack = normalizeSearchTerm(
				[
					article.title,
					article.description,
					article.authorName,
					...article.tags,
				].join(' '),
			);
			if (query && !haystack.includes(query)) return false;
			if (author && !normalizeSearchTerm(article.authorName).includes(author)) {
				return false;
			}
			if (
				after !== undefined &&
				(!article.publishedAt || article.publishedAt.getTime() < after)
			) {
				return false;
			}
			if (
				before !== undefined &&
				(!article.publishedAt || article.publishedAt.getTime() > before)
			) {
				return false;
			}
			return true;
		});

		const offset = Math.max(0, filters.offset ?? 0);
		const limit = Math.min(40, Math.max(1, filters.limit ?? 20));
		return {
			items: matching.slice(offset, offset + limit),
			total: matching.length,
		};
	}

	private async searchGoogleArticles(
		filters: SourceArticleSearchOptions,
	): Promise<{ items: ExternalArticlePreview[]; total: number }> {
		const apiKey = this.configService?.get<string>(
			'GOOGLE_CUSTOM_SEARCH_API_KEY',
		);
		const searchEngineId = this.configService?.get<string>(
			'GOOGLE_CUSTOM_SEARCH_ENGINE_ID',
		);
		if (!apiKey || !searchEngineId) {
			throw new ServiceUnavailableException(
				'Google Programmable Search is not configured for Viblo discovery',
			);
		}

		const offset = Math.max(0, filters.offset ?? 0);
		const limit = Math.min(40, Math.max(1, filters.limit ?? 20));
		return this.fetchGoogleArticles(
			filters,
			offset,
			limit,
			apiKey,
			searchEngineId,
		);
	}

	private async fetchGoogleArticles(
		filters: SourceArticleSearchOptions,
		offset: number,
		limit: number,
		apiKey: string,
		searchEngineId: string,
	): Promise<{ items: ExternalArticlePreview[]; total: number }> {
		const queryParts = ['site:viblo.asia/p'];
		if (filters.q?.trim()) queryParts.push(filters.q.trim());
		if (filters.author?.trim()) queryParts.push(filters.author.trim());
		if (filters.publishedAfter) {
			queryParts.push(
				`after:${new Date(filters.publishedAfter).toISOString().slice(0, 10)}`,
			);
		}
		if (filters.publishedBefore) {
			queryParts.push(
				`before:${new Date(filters.publishedBefore).toISOString().slice(0, 10)}`,
			);
		}

		const query = queryParts.join(' ');
		const after = filters.publishedAfter
			? new Date(filters.publishedAfter).getTime()
			: undefined;
		const before = filters.publishedBefore
			? new Date(filters.publishedBefore).getTime()
			: undefined;
		const items: ExternalArticlePreview[] = [];
		let total = 0;
		let start = offset + 1;

		while (
			items.length < limit &&
			start <= GOOGLE_SEARCH_MAX_RESULTS &&
			(start === offset + 1 || start <= total)
		) {
			const pageSize = Math.min(
				GOOGLE_SEARCH_PAGE_SIZE,
				limit - items.length,
				GOOGLE_SEARCH_MAX_RESULTS - start + 1,
			);
			const page = await this.fetchGoogleSearchPage(
				query,
				start,
				pageSize,
				apiKey,
				searchEngineId,
			);
			if (start === offset + 1) total = page.total;

			for (const result of page.items) {
				const article = this.toGoogleArticlePreview(result);
				if (
					!article ||
					!this.matchesArticleFilters(article, filters, after, before)
				) {
					continue;
				}
				items.push(article);
				if (items.length >= limit) break;
			}

			start += pageSize;
			if (!page.items.length) break;
		}

		return { items, total };
	}

	private async fetchGoogleSearchPage(
		query: string,
		start: number,
		num: number,
		apiKey: string,
		searchEngineId: string,
	): Promise<GoogleSearchPage> {
		const cacheKey = AppCacheKeyBuilder.build({
			query,
			start,
			num,
			searchEngineId,
		});
		const loadPage = () =>
			this.requestGoogleSearchPage(query, start, num, apiKey, searchEngineId);

		return this.cache
			? this.cache.getOrSet(
					GOOGLE_SEARCH_CACHE_NAMESPACE,
					cacheKey,
					GOOGLE_SEARCH_CACHE_TTL_MS,
					loadPage,
				)
			: loadPage();
	}

	private async requestGoogleSearchPage(
		query: string,
		start: number,
		num: number,
		apiKey: string,
		searchEngineId: string,
	): Promise<GoogleSearchPage> {
		const url = new URL(GOOGLE_SEARCH_URL);
		url.searchParams.set('key', apiKey);
		url.searchParams.set('cx', searchEngineId);
		url.searchParams.set('q', query);
		url.searchParams.set('start', String(start));
		url.searchParams.set('num', String(num));

		let response: Response;
		try {
			response = await fetch(url.toString(), {
				headers: { accept: 'application/json' },
				redirect: 'error',
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
			});
		} catch (error) {
			if (error instanceof Error && error.name === 'TimeoutError') {
				throw new BadGatewayException(
					'Google Programmable Search timed out while searching Viblo',
				);
			}
			throw new BadGatewayException(
				'Unable to reach Google Programmable Search',
			);
		}

		if (!response.ok) {
			throw new BadGatewayException(
				`Google Programmable Search returned HTTP ${response.status}; check the API key, search engine ID, and quota`,
			);
		}

		const text = await readLimitedResponseText(
			response,
			MAX_SEARCH_SIZE_BYTES,
			'Google search response exceeds the size limit',
		);
		let payload: unknown;
		try {
			payload = JSON.parse(text);
		} catch {
			throw new BadGatewayException(
				'Google Programmable Search returned invalid JSON',
			);
		}

		return this.parseGoogleSearchPage(payload);
	}

	private parseGoogleSearchPage(payload: unknown): GoogleSearchPage {
		if (!isRecord(payload) || !isRecord(payload.searchInformation)) {
			throw new BadGatewayException(
				'Google Programmable Search returned an invalid response',
			);
		}

		const totalValue = payload.searchInformation.totalResults;
		const total =
			typeof totalValue === 'string' ? Number(totalValue) : totalValue;
		if (
			typeof total !== 'number' ||
			!Number.isSafeInteger(total) ||
			total < 0
		) {
			throw new BadGatewayException(
				'Google Programmable Search returned invalid result metadata',
			);
		}

		const rawItems = payload.items ?? [];
		if (!Array.isArray(rawItems)) {
			throw new BadGatewayException(
				'Google Programmable Search returned invalid results',
			);
		}

		return {
			items: rawItems.filter((item): item is GoogleSearchItem =>
				isRecord(item),
			),
			total,
		};
	}

	private toGoogleArticlePreview(
		item: GoogleSearchItem,
	): ExternalArticlePreview | null {
		if (typeof item.link !== 'string' || typeof item.title !== 'string') {
			return null;
		}

		let resultUrl: URL;
		try {
			resultUrl = new URL(item.link);
		} catch {
			return null;
		}
		const externalId = this.getExternalId(item.link);
		if (
			resultUrl.protocol !== 'https:' ||
			resultUrl.hostname !== 'viblo.asia' ||
			resultUrl.port ||
			resultUrl.username ||
			resultUrl.password ||
			!externalId
		) {
			return null;
		}

		const title = item.title.trim();
		if (!title) return null;
		const meta = this.getGoogleMeta(item.pagemap);
		const pagemap = isRecord(item.pagemap) ? item.pagemap : {};
		const coverImage =
			this.getMetaValue(meta, 'og:image') ||
			this.getPagemapImage(pagemap.cse_thumbnail) ||
			this.getPagemapImage(pagemap.cse_image);
		const tags = this.getMetaValues(meta, 'article:tag', 'keywords')
			.flatMap((value) => value.split(','))
			.map((tag) => tag.trim())
			.filter(Boolean);
		const canonicalUrl = this.validateArticleUrl(externalId, item.link);

		return {
			externalId,
			articleUrl: canonicalUrl,
			title,
			authorName:
				this.getMetaValue(
					meta,
					'author',
					'article:author',
					'og:article:author',
					'twitter:creator',
				) || '',
			description:
				(typeof item.snippet === 'string' && item.snippet.trim()) ||
				this.getMetaValue(meta, 'og:description', 'description'),
			publishedAt:
				this.parseDate(
					this.getMetaValue(
						meta,
						'article:published_time',
						'datepublished',
						'date',
					),
				) ?? null,
			tags,
			coverImage: this.safeCoverImage(coverImage),
		};
	}

	private getGoogleMeta(value: unknown): Record<string, unknown> {
		if (!isRecord(value) || !Array.isArray(value.metatags)) return {};
		const meta = value.metatags.find(isRecord);
		return meta ?? {};
	}

	private getMetaValue(
		meta: Record<string, unknown>,
		...keys: string[]
	): string {
		for (const key of keys) {
			const value = meta[key];
			if (typeof value === 'string' && value.trim()) return value.trim();
			if (Array.isArray(value)) {
				const first = value.find(
					(entry): entry is string =>
						typeof entry === 'string' && Boolean(entry.trim()),
				);
				if (first) return first.trim();
			}
		}
		return '';
	}

	private getMetaValues(
		meta: Record<string, unknown>,
		...keys: string[]
	): string[] {
		return keys.flatMap((key) => {
			const value = meta[key];
			if (typeof value === 'string') return [value];
			if (Array.isArray(value)) {
				return value.filter(
					(entry): entry is string => typeof entry === 'string',
				);
			}
			return [];
		});
	}

	private getPagemapImage(value: unknown): string {
		if (!Array.isArray(value)) return '';
		const image = value.find(isRecord);
		return image && typeof image.src === 'string' ? image.src : '';
	}

	private matchesArticleFilters(
		article: ExternalArticlePreview,
		filters: SourceArticleSearchOptions,
		after?: number,
		before?: number,
	): boolean {
		const author = normalizeSearchTerm(filters.author);
		if (author && !normalizeSearchTerm(article.authorName).includes(author)) {
			return false;
		}
		if (
			after !== undefined &&
			(!article.publishedAt || article.publishedAt.getTime() < after)
		) {
			return false;
		}
		if (
			before !== undefined &&
			(!article.publishedAt || article.publishedAt.getTime() > before)
		) {
			return false;
		}
		return true;
	}

	private hasSearchFilters(filters: SourceArticleSearchOptions): boolean {
		return Boolean(
			normalizeSearchTerm(filters.q) ||
			normalizeSearchTerm(filters.author) ||
			filters.publishedAfter ||
			filters.publishedBefore,
		);
	}

	async fetchArticle(
		externalId: string,
		articleUrl: string,
	): Promise<ExternalArticleDetails> {
		const canonicalUrl = this.validateArticleUrl(externalId, articleUrl);
		let response: Response;
		try {
			response = await fetch(canonicalUrl, {
				headers: { accept: 'text/html' },
				redirect: 'error',
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
			});
		} catch (error) {
			if (error instanceof Error && error.name === 'TimeoutError') {
				throw new BadGatewayException(
					'Viblo article fetch timed out',
				);
			}
			throw new BadGatewayException('Unable to reach Viblo article');
		}
		if (!response.ok) {
			throw new BadGatewayException(
				`Viblo returned HTTP ${response.status} for the selected article`,
			);
		}

		const html = await readLimitedResponseText(
			response,
			MAX_ARTICLE_SIZE_BYTES,
			'Viblo article exceeds the import size limit',
		);

		const $ = load(html);
		const body = $('.article-content__body .md-contents').first();
		if (!body.length) {
			throw new BadGatewayException(
				'Viblo article content could not be found in the page',
			);
		}
		body.find('script, style, iframe, object, embed, form').remove();

		const content: TipTapNode[] = [];
		body.children().each((_, child) => {
			content.push(...this.convertBlock($, $(child)));
		});
		if (!content.length) {
			throw new BadGatewayException('Viblo article has no importable content');
		}

		const title = this.meta($, 'og:title') || $('title').first().text().trim();
		if (!title) {
			throw new BadGatewayException('Viblo article title could not be found');
		}
		const description =
			this.meta($, 'description') || this.meta($, 'og:description');
		const publishedAt =
			this.parseDate(this.meta($, 'article:published_time')) ??
			this.parseDate(this.meta($, 'datePublished'));
		const tags = this.meta($, 'article:tag')
			.split(',')
			.map((tag) => tag.trim())
			.filter(Boolean);
		const document = sanitizeTipTapDoc({ type: 'doc', content });

		return {
			externalId,
			articleUrl: canonicalUrl,
			title: title.trim(),
			authorName: $('.post-author__name').first().text().trim(),
			description: description.trim(),
			publishedAt,
			tags,
			coverImage: this.safeCoverImage(this.meta($, 'og:image')),
			content: document,
		};
	}

	private async fetchNewestFeed(): Promise<ExternalArticlePreview[]> {
		let response: Response;
		try {
			response = await fetch(VIBLO_RSS_URL, {
				headers: { accept: 'application/rss+xml, application/xml, text/xml' },
				redirect: 'error',
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
			});
		} catch (error) {
			if (error instanceof Error && error.name === 'TimeoutError') {
				throw new BadGatewayException('Viblo RSS fetch timed out');
			}
			throw new BadGatewayException('Unable to reach Viblo RSS feed');
		}
		if (!response.ok) {
			throw new BadGatewayException(
				`Viblo RSS returned HTTP ${response.status}`,
			);
		}

		const xml = await readLimitedResponseText(
			response,
			MAX_RSS_SIZE_BYTES,
			'Viblo RSS exceeds the response size limit',
		);

		const $ = load(xml, { xmlMode: true });
		const articles: ExternalArticlePreview[] = [];
		$('item').each((_, item) => {
			const entry = $(item);
			const articleUrl = entry.children('link').first().text().trim();
			const externalId = this.getExternalId(articleUrl);
			if (!externalId) {
				throw new BadGatewayException(
					'Viblo RSS contained an article with an invalid URL',
				);
			}

			const creator =
				entry.find('dc\\:creator').first().text().trim() ||
				entry.find('creator').first().text().trim();
			const tags = entry
				.find('category')
				.map((__, category) => $(category).text().trim())
				.get()
				.filter(Boolean);

			articles.push({
				externalId,
				articleUrl: this.validateArticleUrl(externalId, articleUrl),
				title: entry.children('title').first().text().trim(),
				authorName: creator,
				description: entry.children('description').first().text().trim(),
				publishedAt: this.parseDate(
					entry.children('pubDate').first().text().trim(),
				),
				tags,
				coverImage: null,
			});
		});

		return articles;
	}

	private convertBlock($: CheerioAPI, node: CheerioSelection): TipTapNode[] {
		const tag = String(node.prop('tagName') || '').toLowerCase();
		const text = normalizeText(node.text());

		if (tag === 'p') return this.paragraph(text);
		if (/^h[1-6]$/.test(tag)) {
			if (!text) return [];
			return [
				{
					type: 'heading',
					attrs: { level: Number(tag.slice(1)) },
					content: [{ type: 'text', text }],
				},
			];
		}
		if (tag === 'pre') {
			const code = node.text().replace(/\r\n/g, '\n').trimEnd();
			if (!code) return [];
			const languageClass = node.find('code').attr('class') || '';
			const language = languageClass.match(/language-([a-zA-Z0-9_-]{1,32})/);
			return [
				{
					type: 'codeBlock',
					...(language ? { attrs: { language: language[1] } } : {}),
					content: [{ type: 'text', text: code }],
				},
			];
		}
		if (tag === 'blockquote') {
			const children: TipTapNode[] = [];
			node.children().each((_, child) => {
				children.push(...this.convertBlock($, $(child)));
			});
			return children.length ? [{ type: 'blockquote', content: children }] : [];
		}
		if (tag === 'ul' || tag === 'ol') {
			const items: TipTapNode[] = [];
			node.children('li').each((_, child) => {
				const item = $(child).clone();
				item.children('ul, ol').remove();
				const itemText = normalizeText(item.text());
				if (itemText) {
					items.push({
						type: 'listItem',
						content: [
							{
								type: 'paragraph',
								content: [{ type: 'text', text: itemText }],
							},
						],
					});
				}
			});
			if (!items.length) return [];
			return [
				{ type: tag === 'ul' ? 'bulletList' : 'orderedList', content: items },
			];
		}
		if (tag === 'hr') return [{ type: 'horizontalRule' }];
		if (tag === 'table') return this.convertTable($, node);
		if (tag === 'div' || tag === 'section') {
			const children: TipTapNode[] = [];
			node.children().each((_, child) => {
				children.push(...this.convertBlock($, $(child)));
			});
			return children.length ? children : this.paragraph(text);
		}

		return this.paragraph(text);
	}

	private convertTable($: CheerioAPI, table: CheerioSelection): TipTapNode[] {
		const rows: TipTapNode[] = [];
		table.find('tr').each((_, row) => {
			const cells: TipTapNode[] = [];
			$(row)
				.children('th, td')
				.each((__, cell) => {
					const cellNode = $(cell);
					const text = normalizeText(cellNode.text());
					cells.push({
						type:
							String(cellNode.prop('tagName')).toLowerCase() === 'th'
								? 'tableHeader'
								: 'tableCell',
						content: text
							? [
									{
										type: 'paragraph',
										content: [{ type: 'text', text }],
									},
								]
							: [{ type: 'paragraph', content: [] }],
					});
				});
			if (cells.length) rows.push({ type: 'tableRow', content: cells });
		});
		return rows.length ? [{ type: 'table', content: rows }] : [];
	}

	private paragraph(text: string): TipTapNode[] {
		return text
			? [{ type: 'paragraph', content: [{ type: 'text', text }] }]
			: [];
	}

	private meta($: CheerioAPI, name: string): string {
		return (
			$(`meta[property="${name}"]`).attr('content') ||
			$(`meta[name="${name}"]`).attr('content') ||
			''
		);
	}

	private parseDate(value: string): Date | null {
		if (!value) return null;
		const date = new Date(value);
		return Number.isNaN(date.getTime()) ? null : date;
	}

	private safeCoverImage(value: string): string | null {
		if (!value) return null;
		try {
			const url = new URL(value);
			if (
				url.protocol === 'https:' &&
				(url.hostname === 'images.viblo.asia' || url.hostname === 'viblo.asia')
			) {
				return url.toString();
			}
		} catch {
			return null;
		}
		return null;
	}

	private getExternalId(articleUrl: string): string | null {
		try {
			const url = new URL(articleUrl);
			const match = url.pathname.match(
				/^\/p\/[a-zA-Z0-9-]+-([a-zA-Z0-9]{11})$/,
			);
			return match?.[1] ?? null;
		} catch {
			return null;
		}
	}

	private validateArticleUrl(externalId: string, articleUrl: string): string {
		let url: URL;
		try {
			url = new URL(articleUrl);
		} catch {
			throw new BadRequestException('Invalid Viblo article URL');
		}

		if (
			url.protocol !== 'https:' ||
			url.hostname !== 'viblo.asia' ||
			url.port ||
			url.username ||
			url.password
		) {
			throw new BadRequestException(
				'Only canonical HTTPS Viblo article URLs are supported',
			);
		}

		const parsedId = this.getExternalId(url.toString());
		if (!parsedId || parsedId !== externalId) {
			throw new BadRequestException(
				'Viblo article URL does not match the selected article ID',
			);
		}

		return `https://viblo.asia${url.pathname}`;
	}
}

function normalizeText(value: string): string {
	return value.replace(/\s+/g, ' ').trim();
}

function normalizeSearchTerm(value?: string): string {
	return value?.trim().toLocaleLowerCase() ?? '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
