import { BaseEntity } from '@modules/shared/base/base.entity';
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import {
	ContentSourceProvider,
	ExternalArticleStatus,
} from '../content-source.types';
import { ContentSource } from './content-source.entity';

@Entity('external_articles')
@Index(
	'uq_external_articles_provider_external_id',
	['provider', 'externalId'],
	{ unique: true },
)
@Index('idx_external_articles_source_published', ['sourceId', 'publishedAt'])
@Index('idx_external_articles_status_created', ['status', 'created_at'])
export class ExternalArticle extends BaseEntity {
	@Column({ type: 'varchar', length: 32 })
	provider: ContentSourceProvider;

	@Column({ type: 'varchar', length: 32 })
	externalId: string;

	@Column({ type: 'uuid', nullable: true })
	sourceId: string | null;

	@ManyToOne(() => ContentSource, (source) => source.articles, {
		nullable: true,
		onDelete: 'SET NULL',
	})
	@JoinColumn({ name: 'sourceId' })
	source: ContentSource | null;

	@Column({ type: 'text' })
	articleUrl: string;

	@Column({ type: 'text' })
	title: string;

	@Column({ type: 'varchar', length: 255, nullable: true })
	authorName: string | null;

	@Column({ type: 'text', nullable: true })
	description: string | null;

	@Column({ type: 'timestamptz', nullable: true })
	publishedAt: Date | null;

	@Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
	tags: string[];

	@Column({ type: 'text', nullable: true })
	coverImage: string | null;

	@Column({ type: 'jsonb', nullable: true })
	content: Record<string, any> | null;

	@Column({
		type: 'varchar',
		length: 32,
		default: ExternalArticleStatus.DISCOVERED,
	})
	status: ExternalArticleStatus;

	@Column({ type: 'timestamptz', nullable: true })
	importedAt: Date | null;

	@Column({ type: 'uuid', nullable: true })
	postId: string | null;
}
