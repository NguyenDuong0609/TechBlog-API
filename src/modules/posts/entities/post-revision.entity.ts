import {
	Column,
	CreateDateColumn,
	Entity,
	Index,
	JoinColumn,
	ManyToOne,
	PrimaryGeneratedColumn,
	Unique,
} from 'typeorm';
import { Post } from './post.entity';
import { PostStatus } from '@common/enums';
import { User } from '../../users/entities/user.entity';

@Entity('post_revisions')
@Unique('uq_post_revisions_post_version', ['postId', 'version'])
@Index('idx_post_revisions_post_version', ['postId', 'version'])
export class PostRevision {
	@PrimaryGeneratedColumn('uuid')
	id: string;

	@Column({ type: 'uuid' })
	postId: string;

	@ManyToOne(() => Post, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'postId' })
	post: Post;

	@Column({ type: 'int' })
	version: number;

	@Column({ type: 'varchar', length: 255 })
	title: string;

	@Column({ type: 'jsonb' })
	content: Record<string, any>;

	@Column({ type: 'text', nullable: true })
	excerpt?: string;

	@Column({
		type: 'enum',
		enum: PostStatus,
		enumName: 'post_status_enum',
	})
	status: PostStatus;

	@Column({ type: 'uuid', nullable: true })
	createdBy?: string;

	@ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
	@JoinColumn({ name: 'createdBy' })
	creator?: User;

	@CreateDateColumn({ type: 'timestamptz' })
	created_at: Date;
}
