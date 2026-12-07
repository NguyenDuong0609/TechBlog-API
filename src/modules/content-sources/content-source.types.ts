export enum ContentSourceProvider {
	VIBLO = 'VIBLO',
}

export enum ExternalArticleStatus {
	DISCOVERED = 'DISCOVERED',
	IMPORTED = 'IMPORTED',
	DRAFT_CREATED = 'DRAFT_CREATED',
}

export interface ContentSourceFilters {
	q?: string;
	author?: string;
	publishedAfter?: string;
	publishedBefore?: string;
}

export interface ExternalArticlePreview {
	externalId: string;
	articleUrl: string;
	title: string;
	authorName: string;
	description: string;
	publishedAt: Date | null;
	tags: string[];
	coverImage: string | null;
}

export interface ExternalArticleDetails extends ExternalArticlePreview {
	content: Record<string, any>;
}

export interface SourceArticleSearchOptions extends ContentSourceFilters {
	offset?: number;
	limit?: number;
}

export interface ContentSourceAdapter {
	searchArticles(
		filters?: SourceArticleSearchOptions,
	): Promise<{ items: ExternalArticlePreview[]; total: number }>;
	fetchArticle(
		externalId: string,
		articleUrl: string,
	): Promise<ExternalArticleDetails>;
}
