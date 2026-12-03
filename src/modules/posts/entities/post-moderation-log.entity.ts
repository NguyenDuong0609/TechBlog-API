import {
	Column,
	CreateDateColumn,
	Entity,
	Index,
	JoinColumn,
	ManyToOne,
	PrimaryGeneratedColumn,
} from 'typeorm';
import { Post } from './post.entity';
import { User } from '../../users/entities/user.entity';

export enum PostModerationAction {
	SUBMITTED = 'SUBMITTED',
	APPROVED = 'APPROVED',
	REJECTED = 'REJECTED',
	ARCHIVED = 'ARCHIVED',
	RESTORED = 'RESTORED',
	WITHDRAWN = 'WITHDRAWN',
	PUBLISHED = 'PUBLISHED',
	SCHEDULED = 'SCHEDULED',
	SCHEDULE_CANCELLED = 'SCHEDULE_CANCELLED',
}

@Entity('post_moderation_logs')
@Index('idx_post_moderation_logs_post_created', ['postId', 'created_at'])
export class PostModerationLog {
	@PrimaryGeneratedColumn('uuid')
	id: string;

	@Column({ type: 'uuid' })
	postId: string;

	@ManyToOne(() => Post, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'postId' })
	post: Post;

	@Column({
		type: 'enum',
		enum: PostModerationAction,
		enumName: 'post_moderation_action_enum',
	})
	action: PostModerationAction;

	@Column({ type: 'uuid', nullable: true })
	actorId?: string;

	@ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
	@JoinColumn({ name: 'actorId' })
	actor?: User;

	@Column({ type: 'text', nullable: true })
	reason?: string;

	@CreateDateColumn({ type: 'timestamptz' })
	created_at: Date;
}
