import {
	BadRequestException,
	ForbiddenException,
	Inject,
	Injectable,
	NotFoundException,
	Optional,
	UnauthorizedException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { BaseServiceAbstract } from 'src/services/base/base.abstract.service';
import { Notification } from '../entities/notification.entity';
import { NotificationPreference } from '../entities/notification-preference.entity';
import { NotificationsRepositoryInterface } from '../interfaces/notifications.interface';
import { CreateNotificationDto } from '../dto/create-notification.dto';
import { QueryNotificationDto } from '../dto/query-notification.dto';
import { UpdateNotificationPreferenceDto } from '../dto/update-notification-preference.dto';
import { SocketService } from '../../socket/services/socket.service';
import { AppCacheService } from '@modules/shared/base/cache/app-cache.service';
import { AppCacheKeyBuilder } from '@modules/shared/base/cache/app-cache-key.builder';
import { FindAllResponse } from 'src/types/common.type';
import { NotificationType } from '@common/enums';
import { User } from '../../users/entities/user.entity';
import { MetricsRegistry } from 'src/observability/metrics.registry';

export interface EmailQueueDispatcherInterface {
	addEmailJob(data: any): Promise<string>;
}

export const NOTIFICATIONS_CACHE_NAMESPACE = 'notifications';
const NOTIFICATIONS_CACHE_TTL_MS = 15_000;

const EMAIL_NOTIFICATION_TYPES = new Set<NotificationType>([
	NotificationType.POST_APPROVED,
	NotificationType.POST_REJECTED,
	NotificationType.REPLY,
]);

const MANDATORY_IN_APP_TYPES = new Set<NotificationType>([
	NotificationType.POST_APPROVED,
	NotificationType.POST_REJECTED,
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
		@Optional()
		@InjectRepository(NotificationPreference)
		private readonly preferenceRepository?: Repository<NotificationPreference>,
		@Optional()
		private readonly metrics?: MetricsRegistry,
	) {
		super(notificationRepository);
	}

	override async create(
		dto: CreateNotificationDto,
	): Promise<Notification | null> {
		const prefMap = await this.loadPreferenceMap([dto.userId]);
		const pref = prefMap.get(`${dto.userId}:${dto.type}`);
		const inAppEnabled = MANDATORY_IN_APP_TYPES.has(
			dto.type as NotificationType,
		)
			? true
			: (pref?.inAppEnabled ?? true);
		const emailEnabled = pref?.emailEnabled ?? true;

		let notification: Notification | null = null;
		if (inAppEnabled) {
			notification = await this.notificationRepository.create({
				...dto,
				isRead: false,
			});
			this.metrics?.recordNotificationCreated(String(dto.type), 'in_app');
			this.emitRealtime(notification);
			await this.cache?.invalidate(NOTIFICATIONS_CACHE_NAMESPACE);
		}

		if (
			emailEnabled &&
			EMAIL_NOTIFICATION_TYPES.has(dto.type as NotificationType)
		) {
			this.metrics?.recordNotificationCreated(String(dto.type), 'email');
			this.enqueueEmails([
				notification ??
					({
						userId: dto.userId,
						type: dto.type,
						title: dto.title,
						message: dto.message,
						data: dto.data,
					} as Notification),
			]);
		}

		return notification;
	}

	async createMany(dtos: CreateNotificationDto[]): Promise<Notification[]> {
		if (!dtos.length) return [];

		const userIds = Array.from(new Set(dtos.map((d) => d.userId)));
		const prefMap = await this.loadPreferenceMap(userIds);

		const inAppDtos: Array<CreateNotificationDto & { isRead: boolean }> = [];
		const emailOnlyItems: Notification[] = [];

		for (const dto of dtos) {
			const pref = prefMap.get(`${dto.userId}:${dto.type}`);
			const inAppEnabled = MANDATORY_IN_APP_TYPES.has(
				dto.type as NotificationType,
			)
				? true
				: (pref?.inAppEnabled ?? true);
			const emailEnabled = pref?.emailEnabled ?? true;

			if (inAppEnabled) {
				inAppDtos.push({ ...dto, isRead: false });
			} else if (
				emailEnabled &&
				EMAIL_NOTIFICATION_TYPES.has(dto.type as NotificationType)
			) {
				emailOnlyItems.push({
					userId: dto.userId,
					type: dto.type,
					title: dto.title,
					message: dto.message,
					data: dto.data,
				} as Notification);
			}
		}

		let notifications: Notification[] = [];
		if (inAppDtos.length) {
			notifications =
				typeof this.notificationRepository.createMany === 'function'
					? await this.notificationRepository.createMany(inAppDtos)
					: await Promise.all(
							inAppDtos.map((item) => this.notificationRepository.create(item)),
						);

			for (const notification of notifications) {
				this.metrics?.recordNotificationCreated(
					String(notification.type),
					'in_app',
				);
				this.emitRealtime(notification);
			}
			await this.cache?.invalidate(NOTIFICATIONS_CACHE_NAMESPACE);
		}

		const emailTargets = notifications.filter((n) => {
			const pref = prefMap.get(`${n.userId}:${n.type}`);
			return pref?.emailEnabled ?? true;
		});
		for (const item of [...emailTargets, ...emailOnlyItems]) {
			this.metrics?.recordNotificationCreated(String(item.type), 'email');
		}
		this.enqueueEmails([...emailTargets, ...emailOnlyItems]);

		return notifications;
	}

	async getPreferences(userId: string) {
		const saved = this.preferenceRepository
			? await this.preferenceRepository.find({ where: { userId } })
			: [];
		const map = new Map(saved.map((p) => [p.type, p]));

		return Object.values(NotificationType).map((type) => {
			const existing = map.get(type);
			const isMandatoryInApp = MANDATORY_IN_APP_TYPES.has(type);
			return {
				type,
				inAppEnabled: isMandatoryInApp
					? true
					: (existing?.inAppEnabled ?? true),
				emailEnabled: existing?.emailEnabled ?? true,
				mandatoryInApp: isMandatoryInApp,
			};
		});
	}

	async updatePreference(userId: string, dto: UpdateNotificationPreferenceDto) {
		if (!this.preferenceRepository) {
			throw new BadRequestException('Preferences repository unavailable');
		}
		if (MANDATORY_IN_APP_TYPES.has(dto.type) && dto.inAppEnabled === false) {
			throw new BadRequestException(
				`In-app notifications cannot be disabled for ${dto.type}`,
			);
		}

		let pref = await this.preferenceRepository.findOne({
			where: { userId, type: dto.type },
		});
		if (!pref) {
			pref = this.preferenceRepository.create({
				userId,
				type: dto.type,
				inAppEnabled: dto.inAppEnabled ?? true,
				emailEnabled: dto.emailEnabled ?? true,
			});
		} else {
			if (dto.inAppEnabled !== undefined) {
				pref.inAppEnabled = dto.inAppEnabled;
			}
			if (dto.emailEnabled !== undefined) {
				pref.emailEnabled = dto.emailEnabled;
			}
		}

		return this.preferenceRepository.save(pref);
	}

	generateUnsubscribeToken(userId: string, type: NotificationType): string {
		const ttlMs = this.parseTtlMs(
			process.env.NOTIFICATION_UNSUBSCRIBE_TTL || '30d',
		);
		const exp = Date.now() + ttlMs;
		const payloadB64 = Buffer.from(
			JSON.stringify({ userId, type, exp }),
		).toString('base64url');
		const sig = this.signUnsubscribePayload(payloadB64);
		return `${payloadB64}.${sig}`;
	}

	async unsubscribeByToken(
		token: string,
	): Promise<{ success: boolean; type: NotificationType }> {
		const parts = token?.split('.');
		if (!parts || parts.length !== 2) {
			throw new UnauthorizedException('Invalid unsubscribe token');
		}
		const [payloadB64, providedSig] = parts;
		const expectedSig = this.signUnsubscribePayload(payloadB64);

		const providedBuf = Buffer.from(providedSig);
		const expectedBuf = Buffer.from(expectedSig);
		if (
			providedBuf.length !== expectedBuf.length ||
			!crypto.timingSafeEqual(providedBuf, expectedBuf)
		) {
			throw new UnauthorizedException('Invalid unsubscribe token');
		}

		let payload: { userId?: string; type?: NotificationType; exp?: number };
		try {
			payload = JSON.parse(
				Buffer.from(payloadB64, 'base64url').toString('utf8'),
			);
		} catch {
			throw new UnauthorizedException('Invalid unsubscribe token');
		}

		if (
			!payload.userId ||
			!payload.type ||
			!Object.values(NotificationType).includes(payload.type) ||
			!payload.exp ||
			Date.now() > payload.exp
		) {
			throw new UnauthorizedException('Unsubscribe token has expired');
		}

		if (this.preferenceRepository) {
			let pref = await this.preferenceRepository.findOne({
				where: { userId: payload.userId, type: payload.type },
			});
			if (!pref) {
				pref = this.preferenceRepository.create({
					userId: payload.userId,
					type: payload.type,
					inAppEnabled: true,
					emailEnabled: false,
				});
			} else {
				pref.emailEnabled = false;
			}
			await this.preferenceRepository.save(pref);
		}

		return { success: true, type: payload.type };
	}

	private async loadPreferenceMap(
		userIds: string[],
	): Promise<Map<string, NotificationPreference>> {
		const map = new Map<string, NotificationPreference>();
		if (!this.preferenceRepository || !userIds.length) {
			return map;
		}
		const prefs = await this.preferenceRepository.find({
			where: { userId: In(userIds) },
		});
		for (const p of prefs) {
			map.set(`${p.userId}:${p.type}`, p);
		}
		return map;
	}

	private signUnsubscribePayload(payloadB64: string): string {
		const secret =
			process.env.NOTIFICATION_UNSUBSCRIBE_SECRET ||
			process.env.JWT_ACCESS_TOKEN_SECRET ||
			'dev-unsubscribe-secret';
		return crypto
			.createHmac('sha256', secret)
			.update(payloadB64)
			.digest('base64url');
	}

	private parseTtlMs(ttl: string): number {
		const match = /^(\d+)([smhd])$/i.exec(ttl.trim());
		if (!match) return 30 * 24 * 60 * 60 * 1000;
		const val = Number(match[1]);
		switch (match[2].toLowerCase()) {
			case 's':
				return val * 1000;
			case 'm':
				return val * 60 * 1000;
			case 'h':
				return val * 60 * 60 * 1000;
			case 'd':
				return val * 24 * 60 * 60 * 1000;
			default:
				return 30 * 24 * 60 * 60 * 1000;
		}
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

		const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:4200';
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
					const token = this.generateUnsubscribeToken(
						user.id,
						notification.type,
					);
					const unsubscribeUrl = `${frontendUrl}/notifications/unsubscribe?token=${encodeURIComponent(token)}`;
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
								unsubscribeUrl,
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
		this.metrics?.recordNotificationRead();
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
			throw new ForbiddenException(
				'You can only delete your own notifications',
			);
		}

		const result = await super.remove(id);
		await this.cache?.invalidate(NOTIFICATIONS_CACHE_NAMESPACE);
		return result;
	}
}
