import { BaseEntity } from '@modules/shared/base/base.entity';
import { Column, Entity, Index, OneToMany } from 'typeorm';
import {
	ContentSourceFilters,
	ContentSourceProvider,
} from '../content-source.types';
import { ExternalArticle } from './external-article.entity';

@Entity('content_sources')
@Index('uq_content_sources_name', ['name'], { unique: true })
@Index('idx_content_sources_enabled_provider', ['enabled', 'provider'])
export class ContentSource extends BaseEntity {
	@Column({ type: 'varchar', length: 100 })
	name: string;

	@Column({ type: 'varchar', length: 32 })
	provider: ContentSourceProvider;

	@Column({ type: 'boolean', default: true })
	enabled: boolean;

	@Column({ type: 'varchar', length: 100, nullable: true })
	cronPattern: string | null;

	@Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
	filters: ContentSourceFilters;

	@Column({ type: 'timestamptz', nullable: true })
	lastRunAt: Date | null;

	@Column({ type: 'text', nullable: true })
	lastError: string | null;

	@OneToMany(() => ExternalArticle, (article) => article.source)
	articles: ExternalArticle[];
}
