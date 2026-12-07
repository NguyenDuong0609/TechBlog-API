import {
	Body,
	ClassSerializerInterceptor,
	Controller,
	Delete,
	Param,
	ParseUUIDPipe,
	Patch,
	Req,
	UseGuards,
	UseInterceptors,
} from '@nestjs/common';
import {
	ApiBearerAuth,
	ApiOperation,
	ApiParam,
	ApiTags,
} from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { TagsService } from '../services/tags.service';
import { UpdateTagDto } from '../dto/update-tag.dto';
import { JwtAccessTokenGuard } from '@modules/auth/guards/jwt-access-token.guard';
import { RolesGuard } from '@modules/auth/guards/roles.guard';
import { Roles } from 'src/decorators/roles.decorator';
import { USER_ROLE } from '@modules/user-roles/entities/user-role.entity';
import { ApiSuccessMessage } from 'src/decorators/api-success-message.decorator';
import { AuditLogService } from 'src/observability/audit-log.service';
import { RequestWithUser } from 'src/types/requests.type';

@Controller('admin/tags')
@ApiTags('Admin Tags')
@ApiBearerAuth('token')
@UseInterceptors(ClassSerializerInterceptor)
@UseGuards(JwtAccessTokenGuard, RolesGuard)
@Roles(USER_ROLE.ADMIN)
export class AdminTagsController {
	constructor(
		private readonly tagsService: TagsService,
		private readonly auditLog: AuditLogService,
		private readonly dataSource: DataSource,
	) {}

	@Patch(':id')
	@ApiSuccessMessage('TAG_UPDATED')
	@ApiOperation({
		summary: 'Admin update tag',
	})
	@ApiParam({ name: 'id', description: 'Tag UUID' })
	async update(
		@Param('id', ParseUUIDPipe) id: string,
		@Body() updateDto: UpdateTagDto,
		@Req() request: RequestWithUser,
	) {
		return this.dataSource.transaction(async (manager) => {
			const tag = await this.tagsService.updateInTransaction(
				id,
				updateDto,
				manager,
			);
			await this.auditLog.recordEvent(
				{
					eventType: 'business',
					action: 'TAG_UPDATED',
					actorUserId: request.user.id,
					resourceType: 'Tag',
					resourceId: id,
					metadata: { changedFields: Object.keys(updateDto).length },
				},
				manager,
			);
			return tag;
		});
	}

	@Delete(':id')
	@ApiSuccessMessage('TAG_DELETED')
	@ApiOperation({
		summary: 'Admin delete tag (only when usageCount is 0)',
	})
	@ApiParam({ name: 'id', description: 'Tag UUID' })
	async remove(
		@Param('id', ParseUUIDPipe) id: string,
		@Req() request: RequestWithUser,
	) {
		await this.dataSource.transaction(async (manager) => {
			await this.tagsService.removeInTransaction(id, manager);
			await this.auditLog.recordEvent(
				{
					eventType: 'business',
					action: 'TAG_DELETED',
					actorUserId: request.user.id,
					resourceType: 'Tag',
					resourceId: id,
				},
				manager,
			);
		});
	}
}
