import {
	Controller,
	Get,
	Patch,
	Param,
	Body,
	UseInterceptors,
	UseGuards,
	ClassSerializerInterceptor,
	ParseUUIDPipe,
	ForbiddenException,
	Req,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { UpdateUserDto } from './dto/update-user.dto';
import { JwtAccessTokenGuard } from '@modules/auth/guards/jwt-access-token.guard';
import { USER_ROLE } from '@modules/user-roles/entities/user-role.entity';
import {
	ApiBearerAuth,
	ApiOperation,
	ApiParam,
	ApiTags,
} from '@nestjs/swagger';
import { ApiSuccessMessage } from 'src/decorators/api-success-message.decorator';
import { RequestWithUser } from 'src/types/requests.type';
import { AuditLogService } from '../../observability/audit-log.service';
import { DataSource } from 'typeorm';

@Controller('users')
@ApiTags('users')
@ApiBearerAuth('token')
@UseInterceptors(ClassSerializerInterceptor)
@UseGuards(JwtAccessTokenGuard)
export class UsersController {
	constructor(
		private readonly usersService: UsersService,
		private readonly auditLog: AuditLogService,
		private readonly dataSource: DataSource,
	) {}

	@Get('me')
	@ApiOperation({ summary: 'Get current user profile' })
	async getProfile(@Req() request: RequestWithUser) {
		return this.usersService.findOne(request.user.id);
	}

	@Patch('me')
	@ApiSuccessMessage('USER_UPDATED')
	@ApiOperation({
		summary: 'Update current user profile (bio, avatarUrl, socialLinks, etc.)',
	})
	async updateProfile(
		@Req() request: RequestWithUser,
		@Body() updateUserDto: UpdateUserDto,
	) {
		return this.dataSource.transaction(async (manager) => {
			const user = await this.usersService.updateInTransaction(
				request.user.id,
				updateUserDto,
				manager,
			);
			await this.auditLog.recordEvent(
				{
					eventType: 'business',
					action: 'PROFILE_UPDATED',
					actorUserId: request.user.id,
					subjectUserId: request.user.id,
					resourceType: 'User',
					resourceId: request.user.id,
					metadata: { changedFields: Object.keys(updateUserDto).length },
				},
				manager,
			);
			return user;
		});
	}

	@Get(':id')
	@ApiParam({
		name: 'id',
		example: 'c3f68744-8d48-43bf-939e-4e6ad9d7e35b',
		description: 'User UUID',
	})
	async findOne(
		@Param('id', ParseUUIDPipe) id: string,
		@Req() request: RequestWithUser,
	) {
		this.assertSelfOrAdmin(request, id);
		return this.usersService.findOne(id);
	}

	@Patch(':id')
	@ApiSuccessMessage('USER_UPDATED')
	@ApiParam({
		name: 'id',
		example: 'c3f68744-8d48-43bf-939e-4e6ad9d7e35b',
		description: 'User UUID',
	})
	async update(
		@Param('id', ParseUUIDPipe) id: string,
		@Body() updateUserDto: UpdateUserDto,
		@Req() request: RequestWithUser,
	) {
		this.assertSelfOrAdmin(request, id);
		return this.dataSource.transaction(async (manager) => {
			const user = await this.usersService.updateInTransaction(
				id,
				updateUserDto,
				manager,
			);
			await this.auditLog.recordEvent(
				{
					eventType: 'security',
					action: 'USER_UPDATED',
					actorUserId: request.user.id,
					subjectUserId: id,
					resourceType: 'User',
					resourceId: id,
					metadata: { changedFields: Object.keys(updateUserDto).length },
				},
				manager,
			);
			return user;
		});
	}

	private assertSelfOrAdmin(request: RequestWithUser, userId: string): void {
		if (
			request.user.id !== userId &&
			request.user.role?.name !== USER_ROLE.ADMIN
		) {
			throw new ForbiddenException('You can only access your own account');
		}
	}
}
