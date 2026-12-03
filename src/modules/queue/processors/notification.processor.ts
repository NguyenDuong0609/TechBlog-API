import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PinoLogger } from 'nestjs-pino';
import { Job } from 'bullmq';
import {
	NOTIFICATION_JOB_NAMES,
	NotificationCleanupJobData,
	NotificationJobData,
	PostPublishedFanOutJobData,
	PublishScheduledPostJobData,
} from '../interfaces/job-data.interface';
import { assertMockProcessorAllowed } from './mock-processor-policy';
import { createContextLogger } from '../../../configs/logger.config';
import { Post } from '../../posts/entities/post.entity';
import {
	NotificationType as AppNotificationType,
	PostStatus,
} from '@common/enums';
import { FollowsService } from '../../follows/services/follows.service';
import { NotificationsService } from '../../notifications/services/notifications.service';
import { PostsService } from '../../posts/services/posts.service';

const FANOUT_BATCH_SIZE = 500;
const DEFAULT_RETENTION_DAYS = 30;

@Processor('notification-queue')
export class NotificationProcessor extends WorkerHost {
	private readonly logger: PinoLogger;

	constructor(
		@Optional() logger?: PinoLogger,
		@Optional()
		@InjectRepository(Post)
		private readonly postRepository?: Repository<Post>,
		@Optional() private readonly followsService?: FollowsService,
		@Optional() private readonly notificationsService?: NotificationsService,
		@Optional() private readonly configService?: ConfigService,
		@Optional() private readonly postsService?: PostsService,
	) {
		super();
		this.logger = createContextLogger(NotificationProcessor.name, logger);
	}

	async process(
		job: Job<
			| NotificationJobData
			| PostPublishedFanOutJobData
			| NotificationCleanupJobData
		>,
	): Promise<void> {
		this.logger.info(
			{ jobId: job.id, jobName: job.name },
			'Processing notification job',
		);

		try {
			switch (job.name) {
				case NOTIFICATION_JOB_NAMES.POST_PUBLISHED_FANOUT:
					await this.handlePostPublishedFanOut(
						job.data as PostPublishedFanOutJobData,
					);
					break;
				case NOTIFICATION_JOB_NAMES.CLEANUP_OLD_NOTIFICATIONS:
					await this.handleCleanupOldNotifications(
						job.data as NotificationCleanupJobData,
					);
					break;
				case NOTIFICATION_JOB_NAMES.PUBLISH_SCHEDULED_POST:
					await this.postsService?.publishScheduledPost(
						(job.data as PublishScheduledPostJobData).postId,
					);
					break;
				case NOTIFICATION_JOB_NAMES.SCAN_OVERDUE_SCHEDULED_POSTS:
					await this.postsService?.publishOverdueScheduledPosts();
					break;
				default:
					assertMockProcessorAllowed('Notification processor');
					await this.sendNotification();
					break;
			}

			this.logger.info(
				{ jobId: job.id, jobName: job.name },
				'Notification job completed successfully',
			);
		} catch (error) {
			this.logger.error(
				{ err: error, jobId: job.id, jobName: job.name },
				'Notification job failed',
			);
			throw error;
		}
	}

	private async handlePostPublishedFanOut(
		data: PostPublishedFanOutJobData,
	): Promise<void> {
		if (
			!this.postRepository ||
			!this.followsService ||
			!this.notificationsService
		) {
			this.logger.warn(
				{ postId: data.postId },
				'Skipping post published fan-out: dependencies unavailable',
			);
			return;
		}

		const post = await this.postRepository.findOneBy({ id: data.postId });
		if (!post || post.status !== PostStatus.PUBLISHED) {
			this.logger.info(
				{ postId: data.postId },
				'Skipping fan-out: post not found or not published',
			);
			return;
		}

		const notifiedUserIds = new Set<string>([post.authorId]);

		// 1. Fan-out to author followers in batches of 500
		let offset = 0;
		while (true) {
			const batch = await this.followsService.getFollowerIdsBatch(
				post.authorId,
				offset,
				FANOUT_BATCH_SIZE,
			);
			if (!batch.length) break;

			const dtos = [];
			for (const followerId of batch) {
				if (notifiedUserIds.has(followerId)) continue;
				notifiedUserIds.add(followerId);
				dtos.push({
					type: AppNotificationType.NEW_POST_FROM_FOLLOWING,
					title: 'Bài viết mới từ tác giả bạn theo dõi',
					message: `Tác giả vừa đăng bài viết mới: "${post.title}"`,
					userId: followerId,
					actorId: post.authorId,
					data: { postId: post.id, slug: post.slug },
				});
			}

			if (dtos.length) {
				await this.notificationsService.createMany(dtos);
			}

			if (batch.length < FANOUT_BATCH_SIZE) break;
			offset += FANOUT_BATCH_SIZE;
		}

		// 2. Fan-out to category subscribers (in-app only, excluding author & followers)
		if (post.categoryId) {
			let catOffset = 0;
			while (true) {
				const batch = await this.followsService.getCategorySubscriberIdsBatch(
					post.categoryId,
					catOffset,
					FANOUT_BATCH_SIZE,
				);
				if (!batch.length) break;

				const dtos = [];
				for (const subscriberId of batch) {
					if (notifiedUserIds.has(subscriberId)) continue;
					notifiedUserIds.add(subscriberId);
					dtos.push({
						type: AppNotificationType.NEW_POST_IN_CATEGORY,
						title: 'Bài viết mới trong danh mục bạn theo dõi',
						message: `Có bài viết mới: "${post.title}"`,
						userId: subscriberId,
						actorId: post.authorId,
						data: {
							postId: post.id,
							slug: post.slug,
							categoryId: post.categoryId,
						},
					});
				}

				if (dtos.length) {
					await this.notificationsService.createMany(dtos);
				}

				if (batch.length < FANOUT_BATCH_SIZE) break;
				catOffset += FANOUT_BATCH_SIZE;
			}
		}
	}

	private async handleCleanupOldNotifications(
		data: NotificationCleanupJobData,
	): Promise<void> {
		if (!this.notificationsService) return;
		const retentionDays =
			data?.olderThanDays ??
			this.configService?.get<number>('notifications.retentionDays') ??
			DEFAULT_RETENTION_DAYS;
		if (retentionDays <= 0) return;

		const deleted =
			await this.notificationsService.cleanupOldReadNotifications(
				retentionDays,
			);
		this.logger.info(
			{ retentionDays, deleted },
			'Cleaned up old read notifications',
		);
	}

	@OnWorkerEvent('completed')
	onCompleted(job: Job<NotificationJobData>) {
		this.logger.info({ jobId: job.id }, 'Notification job completed');
	}

	@OnWorkerEvent('failed')
	onFailed(job: Job<NotificationJobData>, error: Error) {
		this.logger.error({ err: error, jobId: job.id }, 'Notification job failed');
	}

	private async sendNotification(): Promise<void> {
		// Mock implementation
		return new Promise((resolve) => {
			setTimeout(() => {
				this.logger.debug('Mock notification job completed');
				resolve();
			}, 500);
		});
	}
}
