import {
	Body,
	Controller,
	Get,
	Param,
	ParseUUIDPipe,
	Post,
	Query,
	Req,
	UseGuards,
	UseInterceptors,
	ClassSerializerInterceptor,
} from '@nestjs/common';
import {
	ApiBearerAuth,
	ApiBody,
	ApiOperation,
	ApiParam,
	ApiTags,
} from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { PostsService } from '../services/posts.service';
import { QueryPostDto } from '../dto/query-post.dto';
import { RejectPostDto } from '../dto/approve-reject.dto';
import { SchedulePostDto } from '../dto/schedule-post.dto';
import { JwtAccessTokenGuard } from '@modules/auth/guards/jwt-access-token.guard';
import { RolesGuard } from '@modules/auth/guards/roles.guard';
import { Roles } from 'src/decorators/roles.decorator';
import { USER_ROLE } from '@modules/user-roles/entities/user-role.entity';
import { ApiSuccessMessage } from 'src/decorators/api-success-message.decorator';
import { AuditLogService } from 'src/observability/audit-log.service';
import { RequestWithUser } from 'src/types/requests.type';

@Controller('admin/posts')
@ApiTags('Admin Posts')
@ApiBearerAuth('token')
@UseGuards(JwtAccessTokenGuard, RolesGuard)
@Roles(USER_ROLE.ADMIN)
@UseInterceptors(ClassSerializerInterceptor)
export class AdminPostsController {
	constructor(
		private readonly postsService: PostsService,
		private readonly auditLog: AuditLogService,
		private readonly dataSource: DataSource,
	) {}

	// ADMIN: LIST ALL POSTS (ALL STATUSES)
	@Get()
	@ApiOperation({ summary: 'Admin get all posts across all statuses' })
	async findAllAdmin(@Query() query: QueryPostDto) {
		return this.postsService.findAllAdmin(query);
	}

	// ADMIN: PENDING POSTS COUNT
	@Get('pending-count')
	@ApiOperation({ summary: 'Admin get count of posts pending review' })
	async getPendingCount() {
		return this.postsService.getPendingCount();
	}

	// ADMIN: PUBLISH POST (DIRECT PUBLISH)
	@Post(':id/publish')
	@ApiSuccessMessage('POST_PUBLISHED')
	@ApiOperation({
		summary: 'Admin publish post directly (DRAFT/PENDING -> PUBLISHED)',
	})
	@ApiParam({ name: 'id', description: 'Post UUID' })
	async publish(
		@Param('id', ParseUUIDPipe) id: string,
		@Req() request: RequestWithUser,
	) {
		const { post, isFirstPublish } = await this.dataSource.transaction(
			async (manager) => {
				const result = await this.postsService.publishInTransaction(
					id,
					request.user,
					manager,
				);
				await this.auditLog.recordEvent(
					{
						eventType: 'business',
						action: 'POST_PUBLISHED',
						actorUserId: request.user.id,
						resourceType: 'Post',
						resourceId: id,
					},
					manager,
				);
				return result;
			},
		);

		await this.postsService.notifyAfterApprove(
			post,
			request.user.id,
			isFirstPublish,
		);
		return post;
	}

	// ADMIN APPROVE
	@Post(':id/approve')
	@ApiSuccessMessage('POST_APPROVED')
	@ApiOperation({
		summary: 'Admin approve pending post (PENDING -> PUBLISHED)',
	})
	@ApiParam({ name: 'id', description: 'Post UUID' })
	async approve(
		@Param('id', ParseUUIDPipe) id: string,
		@Req() request: RequestWithUser,
	) {
		const { post, isFirstPublish } = await this.dataSource.transaction(
			async (manager) => {
				const result = await this.postsService.approveInTransaction(
					id,
					request.user.id,
					manager,
				);
				await this.auditLog.recordEvent(
					{
						eventType: 'business',
						action: 'POST_APPROVED',
						actorUserId: request.user.id,
						resourceType: 'Post',
						resourceId: id,
					},
					manager,
				);
				return result;
			},
		);

		await this.postsService.notifyAfterApprove(
			post,
			request.user.id,
			isFirstPublish,
		);
		return post;
	}

	// ADMIN REJECT
	@Post(':id/reject')
	@ApiSuccessMessage('POST_REJECTED')
	@ApiOperation({ summary: 'Admin reject pending post with reason' })
	@ApiParam({ name: 'id', description: 'Post UUID' })
	@ApiBody({ type: RejectPostDto })
	async reject(
		@Param('id', ParseUUIDPipe) id: string,
		@Body() rejectDto: RejectPostDto,
		@Req() request: RequestWithUser,
	) {
		const post = await this.dataSource.transaction(async (manager) => {
			const rejected = await this.postsService.rejectInTransaction(
				id,
				request.user.id,
				rejectDto.reason,
				manager,
			);
			await this.auditLog.recordEvent(
				{
					eventType: 'business',
					action: 'POST_REJECTED',
					actorUserId: request.user.id,
					resourceType: 'Post',
					resourceId: id,
					metadata: { reason: rejectDto.reason },
				},
				manager,
			);
			return rejected;
		});

		await this.postsService.notifyAfterReject(
			post,
			request.user.id,
			rejectDto.reason,
		);
		return post;
	}

	// ADMIN SCHEDULE PUBLISH
	@Post(':id/schedule')
	@ApiSuccessMessage('POST_UPDATED')
	@ApiOperation({ summary: 'Admin schedule post for future publication' })
	@ApiParam({ name: 'id', description: 'Post UUID' })
	@ApiBody({ type: SchedulePostDto })
	async schedule(
		@Param('id', ParseUUIDPipe) id: string,
		@Body() scheduleDto: SchedulePostDto,
		@Req() request: RequestWithUser,
	) {
		const { post, scheduledAt } = await this.dataSource.transaction(
			async (manager) => {
				const result = await this.postsService.scheduleInTransaction(
					id,
					scheduleDto.scheduledAt,
					request.user.id,
					manager,
				);
				await this.auditLog.recordEvent(
					{
						eventType: 'business',
						action: 'POST_SCHEDULED',
						actorUserId: request.user.id,
						resourceType: 'Post',
						resourceId: id,
						metadata: {
							scheduledAt: scheduledAtIso(result.scheduledAt),
						},
					},
					manager,
				);
				return result;
			},
		);

		await this.postsService.schedulePublishJob(post.id, scheduledAt);
		return post;
	}

	// ADMIN CANCEL SCHEDULE
	@Post(':id/cancel-schedule')
	@ApiSuccessMessage('POST_UPDATED')
	@ApiOperation({
		summary: 'Admin cancel scheduled publication (SCHEDULED -> DRAFT)',
	})
	@ApiParam({ name: 'id', description: 'Post UUID' })
	async cancelSchedule(
		@Param('id', ParseUUIDPipe) id: string,
		@Req() request: RequestWithUser,
	) {
		const post = await this.dataSource.transaction(async (manager) => {
			const updated = await this.postsService.cancelScheduleInTransaction(
				id,
				request.user.id,
				manager,
			);
			await this.auditLog.recordEvent(
				{
					eventType: 'business',
					action: 'POST_SCHEDULE_CANCELLED',
					actorUserId: request.user.id,
					resourceType: 'Post',
					resourceId: id,
				},
				manager,
			);
			return updated;
		});

		await this.postsService.cancelScheduledJobIfAny(id);
		return post;
	}
}

function scheduledAtIso(d: Date): string {
	return d instanceof Date ? d.toISOString() : String(d);
}
