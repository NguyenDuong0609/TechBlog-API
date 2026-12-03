import { NotificationsService, NOTIFICATIONS_CACHE_NAMESPACE } from '../services/notifications.service';
import { NotificationType } from '@common/enums';
import { Notification } from '../entities/notification.entity';

describe('NotificationsService', () => {
	let service: NotificationsService;
	let notificationRepo: Record<string, jest.Mock>;
	let socketService: Record<string, jest.Mock>;
	let cache: Record<string, jest.Mock>;
	let queueService: Record<string, jest.Mock>;
	let userRepo: Record<string, jest.Mock>;
	let prefRepo: Record<string, jest.Mock>;

	beforeEach(() => {
		notificationRepo = {
			create: jest.fn(async (dto) => ({
				id: 'notif-1',
				...dto,
				created_at: new Date(),
			})),
			createMany: jest.fn(async (dtos) =>
				dtos.map((dto: any, idx: number) => ({
					id: `notif-${idx + 1}`,
					...dto,
					created_at: new Date(),
				})),
			),
			findByUser: jest.fn(async () => ({ items: [], total: 0 })),
			countUnread: jest.fn(async () => 3),
			markAsRead: jest.fn(async () => true),
			markAllAsRead: jest.fn(async () => undefined),
			deleteOldReadNotifications: jest.fn(async () => 4),
			findOneById: jest.fn(async (id) => ({ id, userId: 'user-1' })),
			remove: jest.fn(async () => true),
		};

		socketService = {
			emitToUser: jest.fn(),
		};

		cache = {
			invalidate: jest.fn(async () => undefined),
			getOrSet: jest.fn(async (_ns, _key, _ttl, fn) => fn()),
		};

		queueService = {
			addEmailJob: jest.fn(async () => 'email-job-1'),
		};

		userRepo = {
			find: jest.fn(async () => [
				{
					id: 'user-1',
					email: 'u1@example.com',
					first_name: 'User',
					last_name: 'One',
					username: 'u1',
				},
			]),
		};

		prefRepo = {
			find: jest.fn(async () => []),
			findOne: jest.fn(async () => null),
			create: jest.fn((v) => v),
			save: jest.fn(async (v) => v),
		};

		service = new NotificationsService(
			notificationRepo as never,
			socketService as never,
			cache as never,
			queueService as never,
			userRepo as never,
			prefRepo as never,
		);
	});

	it('should create a notification and emit realtime event to recipient', async () => {
		const dto = {
			userId: 'user-1',
			type: NotificationType.NEW_COMMENT,
			title: 'New Comment',
			message: 'Someone commented on your post',
			actorId: 'user-2',
		};

		const result = await service.create(dto);

		expect(result).toBeDefined();
		expect(result.id).toBe('notif-1');
		expect(notificationRepo.create).toHaveBeenCalledWith(
			expect.objectContaining({ userId: 'user-1', isRead: false }),
		);
		expect(socketService.emitToUser).toHaveBeenCalledWith(
			'user-1',
			'new_notification',
			expect.objectContaining({ id: 'notif-1', type: NotificationType.NEW_COMMENT }),
		);
		expect(cache.invalidate).toHaveBeenCalledWith(NOTIFICATIONS_CACHE_NAMESPACE);
	});

	it('should return unread count with cache support', async () => {
		const count = await service.getUnreadCount('user-1');
		expect(count).toBe(3);
		expect(cache.getOrSet).toHaveBeenCalled();
	});

	it('should mark notification as read and invalidate cache', async () => {
		const result = await service.markAsRead('notif-1', 'user-1');
		expect(result).toBe(true);
		expect(notificationRepo.markAsRead).toHaveBeenCalledWith('notif-1', 'user-1');
		expect(cache.invalidate).toHaveBeenCalledWith(NOTIFICATIONS_CACHE_NAMESPACE);
	});

	it('should mark all notifications as read for a user', async () => {
		await service.markAllAsRead('user-1');
		expect(notificationRepo.markAllAsRead).toHaveBeenCalledWith('user-1');
		expect(cache.invalidate).toHaveBeenCalledWith(NOTIFICATIONS_CACHE_NAMESPACE);
	});

	it('should batch create notifications, emit realtime, and only email eligible types', async () => {
		const results = await service.createMany([
			{
				userId: 'user-1',
				type: NotificationType.NEW_POST_FROM_FOLLOWING,
				title: 'New Post',
				message: 'Following posted',
			},
			{
				userId: 'user-2',
				type: NotificationType.POST_PENDING,
				title: 'Pending',
				message: 'Pending review',
			},
		]);

		expect(results).toHaveLength(2);
		expect(notificationRepo.createMany).toHaveBeenCalledTimes(1);
		expect(socketService.emitToUser).toHaveBeenCalledTimes(2);
		expect(cache.invalidate).toHaveBeenCalledTimes(1);

		await new Promise((r) => setImmediate(r));
		expect(userRepo.find).toHaveBeenCalledTimes(1);
		expect(queueService.addEmailJob).toHaveBeenCalledTimes(1);
		expect(queueService.addEmailJob).toHaveBeenCalledWith(
			expect.objectContaining({ to: ['u1@example.com'] }),
		);
	});

	it('should clean up old read notifications and invalidate cache', async () => {
		const deleted = await service.cleanupOldReadNotifications(30);
		expect(deleted).toBe(4);
		expect(notificationRepo.deleteOldReadNotifications).toHaveBeenCalledWith(30);
		expect(cache.invalidate).toHaveBeenCalledWith(NOTIFICATIONS_CACHE_NAMESPACE);
	});

	it('should prevent disabling mandatory in-app notifications and honor user preferences + unsubscribe token', async () => {
		await expect(
			service.updatePreference('user-1', {
				type: NotificationType.POST_APPROVED,
				inAppEnabled: false,
			}),
		).rejects.toThrow('cannot be disabled');

		prefRepo.find.mockResolvedValueOnce([
			{
				userId: 'user-1',
				type: NotificationType.NEW_POST_FROM_FOLLOWING,
				inAppEnabled: false,
				emailEnabled: false,
			},
		]);

		const created = await service.create({
			userId: 'user-1',
			type: NotificationType.NEW_POST_FROM_FOLLOWING,
			title: 'New Post',
			message: 'Hello',
		});
		expect(created).toBeNull();
		expect(notificationRepo.create).not.toHaveBeenCalled();

		const token = service.generateUnsubscribeToken(
			'user-1',
			NotificationType.NEW_POST_FROM_FOLLOWING,
		);
		const res = await service.unsubscribeByToken(token);
		expect(res).toEqual({
			success: true,
			type: NotificationType.NEW_POST_FROM_FOLLOWING,
		});
		expect(prefRepo.save).toHaveBeenCalledWith(
			expect.objectContaining({
				userId: 'user-1',
				type: NotificationType.NEW_POST_FROM_FOLLOWING,
				emailEnabled: false,
			}),
		);
	});
});

