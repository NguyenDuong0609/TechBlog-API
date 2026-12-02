import {
	ForbiddenException,
	Inject,
	Injectable,
	NotFoundException,
	Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { BaseServiceAbstract } from 'src/services/base/base.abstract.service';
import { Notification } from '../entities/notification.entity';
import { NotificationsRepositoryInterface } from '../interfaces/notifications.interface';
import { CreateNotificationDto } from '../dto/create-notification.dto';
import { QueryNotificationDto } from '../dto/query-notification.dto';
import { SocketService } from '../../socket/services/socket.service';
import { AppCacheService } from '@modules/shared/base/cache/app-cache.service';
import { AppCacheKeyBuilder } from '@modules/shared/base/cache/app-cache-key.builder';
import { FindAllResponse } from 'src/types/common.type';
import { NotificationType } from '@common/enums';
import { User } from '../../users/entities/user.entity';

export interface EmailQueueDispatcherInterface {
	addEmailJob(data: any): Promise<string>;
}

export const NOTIFICATIONS_CACHE_NAMESPACE = 'notifications';
const NOTIFICATIONS_CACHE_TTL_MS = 15_000;

const EMAIL_NOTIFICATION_TYPES = new Set<NotificationType>([
	NotificationType.POST_APPROVED,
	NotificationType.POST_REJECTED,
	NotificationType.NEW_POST_FROM_FOLLOWING,
	NotificationType.REPLY,
]);

@Injectable()
export class NotificationsService extends BaseServiceAbstract<Notification> {
	constructor(
		@Inject('NotificationsRepositoryInterface')
		private readonly notificationRepository: NotificationsRepositoryInterface,
		private readonly socketService: SocketService,
		@Optional() private readonly cache?: AppCacheService,
		@Optional()
		@Inject('EmailQueueDispatcherInterface')
		private readonly queueService?: EmailQueueDispatcherInterface,
		@Optional()
		@InjectRepository(User)
		private readonly userRepository?: Repository<User>,
	) {
		super(notificationRepository);
	}

	override async create(dto: CreateNotificationDto): Promise<Notification> {
		const notification = await this.notificationRepository.create({
			...dto,
			isRead: false,
		});

		this.emitRealtime(notification);
		this.enqueueEmails([notification]);

		await this.cache?.invalidate(NOTIFICATIONS_CACHE_NAMESPACE);
		return notification;
	}

	async createMany(dtos: CreateNotificationDto[]): Promise<Notification[]> {
		if (!dtos.length) return [];

		const payload = dtos.map((dto) => ({ ...dto, isRead: false }));
		const notifications =
			typeof this.notificationRepository.createMany === 'function'
				? await this.notificationRepository.createMany(payload)
				: await Promise.all(
						payload.map((item) => this.notificationRepository.create(item)),
					);

		for (const notification of notifications) {
			this.emitRealtime(notification);
		}
		this.enqueueEmails(notifications);

		await this.cache?.invalidate(NOTIFICATIONS_CACHE_NAMESPACE);
		return notifications;
	}

	private emitRealtime(notification: Notification): void {
		this.socketService.emitToUser(notification.userId, 'new_notification', {
			id: notification.id,
			type: notification.type,
			title: notification.title,
			message: notification.message,
			data: notification.data,
			createdAt: notification.created_at,
			isRead: false,
			actorId: notification.actorId,
		});
	}

	private enqueueEmails(notifications: Notification[]): void {
		if (!this.queueService || !this.userRepository) return;

		const emailCandidates = notifications.filter((n) =>
			EMAIL_NOTIFICATION_TYPES.has(n.type),
		);
		if (!emailCandidates.length) return;

		const userIds = Array.from(new Set(emailCandidates.map((n) => n.userId)));
		this.userRepository
			.find({
				where: { id: In(userIds) },
				select: ['id', 'email', 'first_name', 'last_name', 'username'],
			})
			.then((users) => {
				const userMap = new Map(users.map((u) => [u.id, u]));
				for (const notification of emailCandidates) {
					const user = userMap.get(notification.userId);
					if (!user?.email) continue;
					const name =
						`${user.first_name || ''} ${user.last_name || ''}`.trim() ||
						user.username;
					this.queueService
						?.addEmailJob({
							to: [user.email],
							subject: notification.title,
							template: 'notification',
							context: {
								name,
								title: notification.title,
								message: notification.message,
								data: notification.data,
							},
						})
						.catch(() => {});
				}
			})
			.catch(() => {});
	}

	async cleanupOldReadNotifications(olderThanDays: number): Promise<number> {
		const deleted =
			await this.notificationRepository.deleteOldReadNotifications(
				olderThanDays,
			);
		if (deleted > 0) {
			await this.cache?.invalidate(NOTIFICATIONS_CACHE_NAMESPACE);
		}
		return deleted;
	}

	async findByUser(
		userId: string,
		query: QueryNotificationDto,
	): Promise<FindAllResponse<Notification>> {
		return this.notificationRepository.findByUser(userId, query);
	}

	async getUnreadCount(userId: string): Promise<number> {
		if (!this.cache) {
			return this.notificationRepository.countUnread(userId);
		}

		return this.cache.getOrSet(
			NOTIFICATIONS_CACHE_NAMESPACE,
			AppCacheKeyBuilder.build({
				route: '/notifications/unread-count',
				params: { userId },
			}),
			NOTIFICATIONS_CACHE_TTL_MS,
			() => this.notificationRepository.countUnread(userId),
		);
	}

	async markAsRead(id: string, userId: string): Promise<boolean> {
		const success = await this.notificationRepository.markAsRead(id, userId);
		if (!success) {
			throw new NotFoundException(
				`Notification #${id} not found or you do not have permission`,
			);
		}
		await this.cache?.invalidate(NOTIFICATIONS_CACHE_NAMESPACE);
		return true;
	}

	async markAllAsRead(userId: string): Promise<void> {
		await this.notificationRepository.markAllAsRead(userId);
		await this.cache?.invalidate(NOTIFICATIONS_CACHE_NAMESPACE);
	}

	override async remove(id: string, userId?: string): Promise<boolean> {
		const existing = await this.notificationRepository.findOneById(id);
		if (!existing) {
			throw new NotFoundException(`Notification #${id} not found`);
		}

		if (userId && existing.userId !== userId) {
			throw new ForbiddenException('You can only delete your own notifications');
		}

		const result = await super.remove(id);
		await this.cache?.invalidate(NOTIFICATIONS_CACHE_NAMESPACE);
		return result;
	}
}

