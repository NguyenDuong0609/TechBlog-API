import {
	Column,
	CreateDateColumn,
	Entity,
	Index,
	JoinColumn,
	ManyToOne,
	PrimaryGeneratedColumn,
	Unique,
	UpdateDateColumn,
} from 'typeorm';
import { NotificationType } from '@common/enums';
import { User } from '../../users/entities/user.entity';

@Entity('notification_preferences')
@Unique('uq_notification_preferences_user_type', ['userId', 'type'])
@Index('idx_notification_preferences_user', ['userId'])
export class NotificationPreference {
	@PrimaryGeneratedColumn('uuid')
	id: string;

	@Column({ type: 'uuid' })
	userId: string;

	@ManyToOne(() => User, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'userId' })
	user: User;

	@Column({
		type: 'enum',
		enum: NotificationType,
		enumName: 'notification_type_enum',
	})
	type: NotificationType;

	@Column({ type: 'boolean', default: true })
	inAppEnabled: boolean;

	@Column({ type: 'boolean', default: true })
	emailEnabled: boolean;

	@CreateDateColumn({ type: 'timestamptz' })
	created_at: Date;

	@UpdateDateColumn({ type: 'timestamptz' })
	updated_at: Date;
}
