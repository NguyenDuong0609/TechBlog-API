jest.mock('@nestjs/bullmq', () => ({
	InjectQueue: () => () => undefined,
	Processor: () => () => undefined,
	WorkerHost: class {},
	OnWorkerEvent: () => () => undefined,
}));

import { Job } from 'bullmq';
import { NotificationProcessor } from './notification.processor';
import { NOTIFICATION_JOB_NAMES } from '../interfaces/job-data.interface';
import { NotificationType, PostStatus } from '@common/enums';

describe('NotificationProcessor', () => {
	let processor: NotificationProcessor;
	let postRepo: Record<string, jest.Mock>;
	let followsService: Record<string, jest.Mock>;
	let notificationsService: Record<string, jest.Mock>;
	let configService: Record<string, jest.Mock>;

	beforeEach(() => {
		postRepo = {
			findOneBy: jest.fn(),
		};
		followsService = {
			getFollowerIdsBatch: jest.fn(),
			getCategorySubscriberIdsBatch: jest.fn(),
		};
		notificationsService = {
			createMany: jest.fn().mockResolvedValue([]),
			cleanupOldReadNotifications: jest.fn().mockResolvedValue(5),
		};
		configService = {
			get: jest.fn().mockReturnValue(30),
		};

		processor = new NotificationProcessor(
			undefined,
			postRepo as never,
			followsService as never,
			notificationsService as never,
			configService as never,
		);
	});

	it('should fan out notifications to followers and deduplicated category subscribers in batches', async () => {
		postRepo.findOneBy.mockResolvedValue({
			id: 'post-1',
			title: 'BullMQ Guide',
			slug: 'bullmq-guide',
			authorId: 'author-1',
			categoryId: 'cat-1',
			status: PostStatus.PUBLISHED,
		});
		followsService.getFollowerIdsBatch.mockResolvedValueOnce([
			'follower-1',
			'follower-2',
			'author-1', // edge case: excluded
		]);
		followsService.getCategorySubscriberIdsBatch.mockResolvedValueOnce([
			'follower-2', // already notified as follower -> excluded
			'author-1', // author -> excluded
			'cat-sub-1',
		]);

		await processor.process({
			id: 'job-1',
			name: NOTIFICATION_JOB_NAMES.POST_PUBLISHED_FANOUT,
			data: { postId: 'post-1' },
		} as unknown as Job<any>);

		expect(followsService.getFollowerIdsBatch).toHaveBeenCalledWith(
			'author-1',
			0,
			500,
		);
		expect(followsService.getCategorySubscriberIdsBatch).toHaveBeenCalledWith(
			'cat-1',
			0,
			500,
		);

		expect(notificationsService.createMany).toHaveBeenNthCalledWith(1, [
			expect.objectContaining({
				type: NotificationType.NEW_POST_FROM_FOLLOWING,
				userId: 'follower-1',
				actorId: 'author-1',
			}),
			expect.objectContaining({
				type: NotificationType.NEW_POST_FROM_FOLLOWING,
				userId: 'follower-2',
				actorId: 'author-1',
			}),
		]);

		expect(notificationsService.createMany).toHaveBeenNthCalledWith(2, [
			expect.objectContaining({
				type: NotificationType.NEW_POST_IN_CATEGORY,
				userId: 'cat-sub-1',
				actorId: 'author-1',
			}),
		]);
	});

	it('should skip fan-out when post is not found or not published', async () => {
		postRepo.findOneBy.mockResolvedValue({
			id: 'post-1',
			status: PostStatus.DRAFT,
		});

		await processor.process({
			id: 'job-2',
			name: NOTIFICATION_JOB_NAMES.POST_PUBLISHED_FANOUT,
			data: { postId: 'post-1' },
		} as unknown as Job<any>);

		expect(notificationsService.createMany).not.toHaveBeenCalled();
	});

	it('should clean up old read notifications using configured retention days', async () => {
		await processor.process({
			id: 'job-3',
			name: NOTIFICATION_JOB_NAMES.CLEANUP_OLD_NOTIFICATIONS,
			data: {},
		} as unknown as Job<any>);

		expect(
			notificationsService.cleanupOldReadNotifications,
		).toHaveBeenCalledWith(30);
	});
});
