import {
	Body,
	ClassSerializerInterceptor,
	Controller,
	Delete,
	Get,
	Header,
	Param,
	ParseIntPipe,
	ParseUUIDPipe,
	Patch,
	Post,
	Query,
	Req,
	UseGuards,
	UseInterceptors,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
	ApiBearerAuth,
	ApiBody,
	ApiOperation,
	ApiParam,
	ApiTags,
} from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { PostsService } from '../services/posts.service';
import { CreatePostDto } from '../dto/create-post.dto';
import { UpdatePostDto } from '../dto/update-post.dto';
import { QueryPostDto } from '../dto/query-post.dto';
import { SearchPostDto } from '../dto/search-post.dto';
import { RejectPostDto } from '../dto/approve-reject.dto';
import { SchedulePostDto } from '../dto/schedule-post.dto';
import { JwtAccessTokenGuard } from '@modules/auth/guards/jwt-access-token.guard';
import { RolesGuard } from '@modules/auth/guards/roles.guard';
import { Roles } from 'src/decorators/roles.decorator';
import { USER_ROLE } from '@modules/user-roles/entities/user-role.entity';
import { ApiSuccessMessage } from 'src/decorators/api-success-message.decorator';
import { AuditLogService } from 'src/observability/audit-log.service';
import { RequestWithUser } from 'src/types/requests.type';

@Controller('posts')
@ApiTags('posts')
@UseInterceptors(ClassSerializerInterceptor)
export class PostsController {
	constructor(
		private readonly postsService: PostsService,
		private readonly auditLog: AuditLogService,
		private readonly dataSource: DataSource,
	) {}

	// 1. PUBLIC LIST
	@Get()
	@ApiOperation({
		summary: 'Get published posts (Public feed)',
		description:
			'Retrieve paginated published posts with category, tags, sorting and full-text search',
	})
	async findPublic(@Query() query: QueryPostDto) {
		return this.postsService.findPublic(query);
	}

	// 2. AUTHOR / ADMIN: GET MY POSTS
	@Get('my')
	@ApiBearerAuth('token')
	@UseGuards(JwtAccessTokenGuard, RolesGuard)
	@Roles(USER_ROLE.ADMIN, USER_ROLE.AUTHOR)
	@ApiOperation({ summary: 'Get current author posts' })
	async findMyPosts(
		@Req() request: RequestWithUser,
		@Query() query: QueryPostDto,
	) {
		return this.postsService.findMyPosts(request.user.id, query);
	}

	// 3. AUTHOR / ADMIN: GET MY POST DETAIL
	@Get('my/:id')
	@ApiBearerAuth('token')
	@UseGuards(JwtAccessTokenGuard, RolesGuard)
	@Roles(USER_ROLE.ADMIN, USER_ROLE.AUTHOR)
	@ApiOperation({ summary: 'Get current author post detail by ID' })
	@ApiParam({ name: 'id', description: 'Post UUID' })
	async findMyPostById(
		@Param('id', ParseUUIDPipe) id: string,
		@Req() request: RequestWithUser,
	) {
		return this.postsService.findMyPostById(id, request.user.id);
	}

	// 4. ADMIN: LIST ALL POSTS (ALL STATUSES)
	@Get('admin')
	@ApiBearerAuth('token')
	@UseGuards(JwtAccessTokenGuard, RolesGuard)
	@Roles(USER_ROLE.ADMIN)
	@ApiOperation({ summary: 'Admin get all posts across all statuses' })
	async findAllAdmin(@Query() query: QueryPostDto) {
		return this.postsService.findAllAdmin(query);
	}

	// 4b. ADMIN: PENDING POSTS COUNT
	@Get('admin/pending-count')
	@ApiBearerAuth('token')
	@UseGuards(JwtAccessTokenGuard, RolesGuard)
	@Roles(USER_ROLE.ADMIN)
	@ApiOperation({ summary: 'Admin get count of posts pending review' })
	async getPendingCount() {
		return this.postsService.getPendingCount();
	}

	// 5. FULL-TEXT SEARCH
	@Get('search')
	@ApiOperation({
		summary: 'Full-text search published posts by title and content',
	})
	async search(@Query() query: SearchPostDto) {
		return this.postsService.search(query);
	}

	// 6. SITEMAP XML
	@Get('sitemap.xml')
	@Header('Content-Type', 'application/xml')
	@ApiOperation({
		summary: 'Generate public SEO sitemap XML of published posts',
	})
	async getSitemap() {
		return this.postsService.generateSitemapXml();
	}

	// 6b. PUBLIC PREVIEW BY SIGNED TOKEN (MUST BE BEFORE :slug)
	@Get('preview/:token')
	@ApiOperation({
		summary: 'Preview unpublished post via signed token (no view increment)',
	})
	@ApiParam({ name: 'token', description: 'Signed preview token' })
	async previewByToken(@Param('token') token: string) {
		return this.postsService.getPostByPreviewToken(token);
	}

	// 6c. OWNER/ADMIN PREVIEW BY ID
	@Get(':id/preview')
	@ApiBearerAuth('token')
	@UseGuards(JwtAccessTokenGuard, RolesGuard)
	@Roles(USER_ROLE.ADMIN, USER_ROLE.AUTHOR)
	@ApiOperation({
		summary: 'Preview post by ID for owner/admin (no view increment)',
	})
	@ApiParam({ name: 'id', description: 'Post UUID' })
	async previewById(
		@Param('id', ParseUUIDPipe) id: string,
		@Req() request: RequestWithUser,
	) {
		return this.postsService.getPostPreview(id, request.user);
	}

	// 6d. CREATE SIGNED PREVIEW TOKEN
	@Post(':id/preview-token')
	@ApiBearerAuth('token')
	@UseGuards(JwtAccessTokenGuard, RolesGuard)
	@Roles(USER_ROLE.ADMIN, USER_ROLE.AUTHOR)
	@ApiOperation({
		summary: 'Generate signed preview link token for unpublished post',
	})
	@ApiParam({ name: 'id', description: 'Post UUID' })
	async createPreviewToken(
		@Param('id', ParseUUIDPipe) id: string,
		@Req() request: RequestWithUser,
	) {
		return this.postsService.generatePreviewToken(id, request.user);
	}

	// 6e. MODERATION LOGS
	@Get(':id/moderation-logs')
	@ApiBearerAuth('token')
	@UseGuards(JwtAccessTokenGuard, RolesGuard)
	@Roles(USER_ROLE.ADMIN, USER_ROLE.AUTHOR)
	@ApiOperation({ summary: 'Get moderation history logs for a post' })
	@ApiParam({ name: 'id', description: 'Post UUID' })
	async getModerationLogs(
		@Param('id', ParseUUIDPipe) id: string,
		@Req() request: RequestWithUser,
	) {
		return this.postsService.getModerationLogs(id, request.user);
	}

	// 6f. REVISIONS LIST
	@Get(':id/revisions')
	@ApiBearerAuth('token')
	@UseGuards(JwtAccessTokenGuard, RolesGuard)
	@Roles(USER_ROLE.ADMIN, USER_ROLE.AUTHOR)
	@ApiOperation({ summary: 'Get revision history for a post' })
	@ApiParam({ name: 'id', description: 'Post UUID' })
	async getRevisions(
		@Param('id', ParseUUIDPipe) id: string,
		@Req() request: RequestWithUser,
	) {
		return this.postsService.getRevisions(id, request.user);
	}

	// 6g. RESTORE REVISION
	@Post(':id/revisions/:version/restore')
	@ApiBearerAuth('token')
	@UseGuards(JwtAccessTokenGuard, RolesGuard)
	@Roles(USER_ROLE.ADMIN, USER_ROLE.AUTHOR)
	@ApiSuccessMessage('POST_RESTORED')
	@ApiOperation({
		summary: 'Restore post content to a specific revision version',
	})
	@ApiParam({ name: 'id', description: 'Post UUID' })
	@ApiParam({ name: 'version', description: 'Revision version number' })
	async restoreRevision(
		@Param('id', ParseUUIDPipe) id: string,
		@Param('version', ParseIntPipe) version: number,
		@Req() request: RequestWithUser,
	) {
		return this.dataSource.transaction(async (manager) => {
			const post = await this.postsService.restoreRevisionInTransaction(
				id,
				version,
				request.user,
				manager,
			);
			await this.auditLog.recordEvent(
				{
					eventType: 'business',
					action: 'POST_REVISION_RESTORED',
					actorUserId: request.user.id,
					resourceType: 'Post',
					resourceId: id,
					metadata: {
						version,
						withdrawnFromReview: Boolean(post.withdrawnFromReview),
					},
				},
				manager,
			);
			return post;
		});
	}

	// 7a. RELATED POSTS (MUST BE BEFORE :slug)
	@Get(':slug/related')
	@ApiOperation({
		summary: 'Get related published posts by category or tags (Public)',
	})
	@ApiParam({ name: 'slug', description: 'Post slug' })
	async findRelated(
		@Param('slug') slug: string,
		@Query('limit') limit?: string,
	) {
		const parsedLimit = limit ? parseInt(limit, 10) : 5;
		return this.postsService.findRelated(
			slug,
			Number.isNaN(parsedLimit) ? 5 : parsedLimit,
		);
	}

	// 7. PUBLIC DETAIL BY SLUG OR ID
	@Get(':slug')
	@ApiOperation({
		summary: 'Get post detail by slug or ID (Public) + increments viewCount',
	})
	@ApiParam({
		name: 'slug',
		example: 'building-scalable-realtime-apis-with-nestjs',
	})
	async findBySlug(
		@Param('slug') slug: string,
		@Req() request: RequestWithUser,
	) {
		return this.postsService.findByIdOrSlug(slug, {
			userId: request?.user?.id,
			ip: request?.ip,
		});
	}

	// 8. CREATE POST
	@Post()
	@Throttle({ default: { limit: 100, ttl: 60000 } })
	@ApiBearerAuth('token')
	@UseGuards(JwtAccessTokenGuard, RolesGuard)
	@Roles(USER_ROLE.ADMIN, USER_ROLE.AUTHOR)
	@ApiSuccessMessage('POST_CREATED')
	@ApiOperation({ summary: 'Create new post in DRAFT status' })
	@ApiBody({ type: CreatePostDto })
	async create(
		@Body() createDto: CreatePostDto,
		@Req() request: RequestWithUser,
	) {
		return this.dataSource.transaction(async (manager) => {
			const post = await this.postsService.createInTransaction(
				createDto,
				request.user.id,
				manager,
			);
			await this.auditLog.recordEvent(
				{
					eventType: 'business',
					action: 'POST_CREATED',
					actorUserId: request.user.id,
					resourceType: 'Post',
					resourceId: post.id,
					metadata: { title: post.title, slug: post.slug },
				},
				manager,
			);
			return post;
		});
	}

	// 7. UPDATE POST
	@Patch(':id')
	@ApiBearerAuth('token')
	@UseGuards(JwtAccessTokenGuard, RolesGuard)
	@Roles(USER_ROLE.ADMIN, USER_ROLE.AUTHOR)
	@ApiSuccessMessage('POST_UPDATED')
	@ApiOperation({ summary: 'Update post (Author or Admin)' })
	@ApiParam({ name: 'id', description: 'Post UUID' })
	async update(
		@Param('id', ParseUUIDPipe) id: string,
		@Body() updateDto: UpdatePostDto,
		@Req() request: RequestWithUser,
	) {
		return this.dataSource.transaction(async (manager) => {
			const post = await this.postsService.updateInTransaction(
				id,
				updateDto,
				request.user,
				manager,
			);
			await this.auditLog.recordEvent(
				{
					eventType: 'business',
					action: 'POST_UPDATED',
					actorUserId: request.user.id,
					resourceType: 'Post',
					resourceId: id,
					metadata: {
						changedFields: Object.keys(updateDto).length,
						withdrawnFromReview: Boolean(post.withdrawnFromReview),
					},
				},
				manager,
			);
			return post;
		});
	}

	// 8. DELETE POST (SOFT DELETE)
	@Delete(':id')
	@ApiBearerAuth('token')
	@UseGuards(JwtAccessTokenGuard, RolesGuard)
	@Roles(USER_ROLE.ADMIN, USER_ROLE.AUTHOR)
	@ApiSuccessMessage('POST_DELETED')
	@ApiOperation({ summary: 'Soft delete post (Author or Admin)' })
	@ApiParam({ name: 'id', description: 'Post UUID' })
	async remove(
		@Param('id', ParseUUIDPipe) id: string,
		@Req() request: RequestWithUser,
	) {
		await this.dataSource.transaction(async (manager) => {
			await this.postsService.softDeleteInTransaction(
				id,
				request.user,
				manager,
			);
			await this.auditLog.recordEvent(
				{
					eventType: 'business',
					action: 'POST_DELETED',
					actorUserId: request.user.id,
					resourceType: 'Post',
					resourceId: id,
				},
				manager,
			);
		});
		await this.postsService.cancelScheduledJobIfAny(id);
	}

	// 8b. RESTORE POST
	@Post(':id/restore')
	@ApiBearerAuth('token')
	@UseGuards(JwtAccessTokenGuard, RolesGuard)
	@Roles(USER_ROLE.ADMIN, USER_ROLE.AUTHOR)
	@ApiSuccessMessage('POST_RESTORED')
	@ApiOperation({ summary: 'Restore soft-deleted post (Author or Admin)' })
	@ApiParam({ name: 'id', description: 'Post UUID' })
	async restore(
		@Param('id', ParseUUIDPipe) id: string,
		@Req() request: RequestWithUser,
	) {
		return this.dataSource.transaction(async (manager) => {
			const post = await this.postsService.restoreInTransaction(
				id,
				request.user,
				manager,
			);
			await this.auditLog.recordEvent(
				{
					eventType: 'business',
					action: 'POST_RESTORED',
					actorUserId: request.user.id,
					resourceType: 'Post',
					resourceId: id,
				},
				manager,
			);
			return post;
		});
	}

	// 9. SUBMIT FOR REVIEW (DRAFT -> PENDING)
	@Post(':id/submit')
	@Throttle({
		default: {
			limit: Number(process.env.POST_SUBMIT_THROTTLE_LIMIT) || 5,
			ttl: Number(process.env.POST_SUBMIT_THROTTLE_TTL_MS) || 60000,
		},
	})
	@ApiBearerAuth('token')
	@UseGuards(JwtAccessTokenGuard, RolesGuard)
	@Roles(USER_ROLE.ADMIN, USER_ROLE.AUTHOR)
	@ApiSuccessMessage('POST_SUBMITTED')
	@ApiOperation({ summary: 'Submit post for review (DRAFT -> PENDING)' })
	@ApiParam({ name: 'id', description: 'Post UUID' })
	async submit(
		@Param('id', ParseUUIDPipe) id: string,
		@Req() request: RequestWithUser,
	) {
		const post = await this.dataSource.transaction(async (manager) => {
			const submitted = await this.postsService.submit(
				id,
				request.user,
				manager,
			);
			await this.auditLog.recordEvent(
				{
					eventType: 'business',
					action: 'POST_SUBMITTED_FOR_REVIEW',
					actorUserId: request.user.id,
					resourceType: 'Post',
					resourceId: id,
				},
				manager,
			);
			return submitted;
		});

		await this.postsService.notifyAdminsPending(post, request.user.id);
		return post;
	}

	// 10. PUBLISH POST (DIRECT PUBLISH - ADMIN ONLY)
	@Post(':id/publish')
	@ApiBearerAuth('token')
	@UseGuards(JwtAccessTokenGuard, RolesGuard)
	@Roles(USER_ROLE.ADMIN)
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

		if (isFirstPublish) {
			await this.postsService.enqueuePostPublishedFanOut(post.id);
		}
		return post;
	}

	// 11. ARCHIVE POST
	@Post(':id/archive')
	@ApiBearerAuth('token')
	@UseGuards(JwtAccessTokenGuard, RolesGuard)
	@Roles(USER_ROLE.ADMIN, USER_ROLE.AUTHOR)
	@ApiSuccessMessage('POST_ARCHIVED')
	@ApiOperation({ summary: 'Archive post (Author or Admin)' })
	@ApiParam({ name: 'id', description: 'Post UUID' })
	async archive(
		@Param('id', ParseUUIDPipe) id: string,
		@Req() request: RequestWithUser,
	) {
		const post = await this.dataSource.transaction(async (manager) => {
			const archived = await this.postsService.archive(
				id,
				request.user,
				manager,
			);
			await this.auditLog.recordEvent(
				{
					eventType: 'business',
					action: 'POST_ARCHIVED',
					actorUserId: request.user.id,
					resourceType: 'Post',
					resourceId: id,
				},
				manager,
			);
			return archived;
		});

		await this.postsService.notifyAuthorArchived(post, request.user.id);
		return post;
	}

	// 12. ADMIN APPROVE
	@Post(':id/approve')
	@ApiBearerAuth('token')
	@UseGuards(JwtAccessTokenGuard, RolesGuard)
	@Roles(USER_ROLE.ADMIN)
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

	// 13. ADMIN REJECT
	@Post(':id/reject')
	@ApiBearerAuth('token')
	@UseGuards(JwtAccessTokenGuard, RolesGuard)
	@Roles(USER_ROLE.ADMIN)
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

	// 14. ADMIN SCHEDULE PUBLISH
	@Post(':id/schedule')
	@ApiBearerAuth('token')
	@UseGuards(JwtAccessTokenGuard, RolesGuard)
	@Roles(USER_ROLE.ADMIN)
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
						metadata: { scheduledAt: scheduledAtIso(result.scheduledAt) },
					},
					manager,
				);
				return result;
			},
		);

		await this.postsService.schedulePublishJob(post.id, scheduledAt);
		return post;
	}

	// 15. ADMIN CANCEL SCHEDULE
	@Post(':id/cancel-schedule')
	@ApiBearerAuth('token')
	@UseGuards(JwtAccessTokenGuard, RolesGuard)
	@Roles(USER_ROLE.ADMIN)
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
