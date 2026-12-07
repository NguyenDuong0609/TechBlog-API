import {
	Body,
	Controller,
	Param,
	Patch,
	Post,
	UseGuards,
	UseInterceptors,
	ClassSerializerInterceptor,
} from '@nestjs/common';
import {
	ApiTags,
	ApiOperation,
	ApiBearerAuth,
	ApiParam,
} from '@nestjs/swagger';
import { CommentsService } from './comments.service';
import { CurrentUserId } from 'src/decorators/current-user.decorator';
import { JwtAccessTokenGuard } from '@modules/auth/guards/jwt-access-token.guard';
import { RolesGuard } from '@modules/auth/guards/roles.guard';
import { Roles } from 'src/decorators/roles.decorator';
import { USER_ROLE } from '@modules/user-roles/entities/user-role.entity';
import { FeatureFlag } from '../../decorators/feature-flag.decorator';
import { HideCommentDto } from './dto/comment.dto';

@ApiTags('Admin Comments')
@ApiBearerAuth('token')
@UseGuards(JwtAccessTokenGuard, RolesGuard)
@Roles(USER_ROLE.ADMIN)
@UseInterceptors(ClassSerializerInterceptor)
@Controller('admin/comments')
@FeatureFlag('comments')
export class AdminCommentsController {
	constructor(private readonly commentsService: CommentsService) {}

	@Post(':id/hide')
	@ApiOperation({ summary: 'Admin hide a comment' })
	@ApiParam({ name: 'id', description: 'Comment UUID' })
	async hideComment(
		@Param('id') id: string,
		@Body() body: HideCommentDto,
		@CurrentUserId() adminId: string,
	) {
		return this.commentsService.hide(id, adminId, body.reason);
	}

	@Patch(':id/hide')
	@ApiOperation({ summary: 'Admin hide a comment (PATCH alias)' })
	@ApiParam({ name: 'id', description: 'Comment UUID' })
	async hideCommentPatch(
		@Param('id') id: string,
		@Body() body: HideCommentDto,
		@CurrentUserId() adminId: string,
	) {
		return this.commentsService.hide(id, adminId, body.reason);
	}

	@Post(':id/unhide')
	@ApiOperation({ summary: 'Admin unhide a comment' })
	@ApiParam({ name: 'id', description: 'Comment UUID' })
	async unhideComment(
		@Param('id') id: string,
		@CurrentUserId() adminId: string,
	) {
		return this.commentsService.unhide(id, adminId);
	}

	@Patch(':id/unhide')
	@ApiOperation({ summary: 'Admin unhide a comment (PATCH alias)' })
	@ApiParam({ name: 'id', description: 'Comment UUID' })
	async unhideCommentPatch(
		@Param('id') id: string,
		@CurrentUserId() adminId: string,
	) {
		return this.commentsService.unhide(id, adminId);
	}
}
