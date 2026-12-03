import {
	Body,
	ClassSerializerInterceptor,
	Controller,
	Delete,
	Get,
	Param,
	ParseUUIDPipe,
	Patch,
	Post,
	Query,
	Req,
	UseGuards,
	UseInterceptors,
} from '@nestjs/common';
import {
	ApiBearerAuth,
	ApiOperation,
	ApiParam,
	ApiQuery,
	ApiTags,
} from '@nestjs/swagger';
import { NotificationsService } from '../services/notifications.service';
import { QueryNotificationDto } from '../dto/query-notification.dto';
import { UpdateNotificationPreferenceDto } from '../dto/update-notification-preference.dto';
import { JwtAccessTokenGuard } from '@modules/auth/guards/jwt-access-token.guard';
import { Public } from 'src/decorators/auth.decorator';
import { ApiSuccessMessage } from 'src/decorators/api-success-message.decorator';
import { RequestWithUser } from 'src/types/requests.type';

@Controller('notifications')
@ApiTags('notifications')
@ApiBearerAuth('token')
@UseGuards(JwtAccessTokenGuard)
@UseInterceptors(ClassSerializerInterceptor)
export class NotificationsController {
	constructor(private readonly notificationsService: NotificationsService) {}

	@Get()
	@ApiOperation({ summary: 'Get current user notifications' })
	async findMyNotifications(
		@Req() request: RequestWithUser,
		@Query() query: QueryNotificationDto,
	) {
		return this.notificationsService.findByUser(request.user.id, query);
	}

	@Get('unread-count')
	@ApiOperation({ summary: 'Get count of unread notifications' })
	async getUnreadCount(@Req() request: RequestWithUser) {
		const count = await this.notificationsService.getUnreadCount(
			request.user.id,
		);
		return { unreadCount: count };
	}

	@Get('preferences')
	@ApiOperation({ summary: 'Get current user notification preferences' })
	async getPreferences(@Req() request: RequestWithUser) {
		return this.notificationsService.getPreferences(request.user.id);
	}

	@Patch('preferences')
	@ApiOperation({ summary: 'Update notification preference for a type' })
	async updatePreference(
		@Req() request: RequestWithUser,
		@Body() dto: UpdateNotificationPreferenceDto,
	) {
		return this.notificationsService.updatePreference(request.user.id, dto);
	}

	@Public()
	@Get('unsubscribe')
	@ApiOperation({
		summary: 'Unsubscribe from a notification email type via signed token',
	})
	@ApiQuery({ name: 'token', required: true })
	async unsubscribeGet(@Query('token') token: string) {
		return this.notificationsService.unsubscribeByToken(token);
	}

	@Public()
	@Post('unsubscribe')
	@ApiOperation({
		summary: 'Unsubscribe from a notification email type via signed token',
	})
	async unsubscribePost(
		@Query('token') queryToken?: string,
		@Body('token') bodyToken?: string,
	) {
		return this.notificationsService.unsubscribeByToken(
			queryToken || bodyToken || '',
		);
	}

	@Patch(':id/read')
	@ApiSuccessMessage('NOTIFICATION_READ')
	@ApiOperation({ summary: 'Mark a notification as read' })
	@ApiParam({ name: 'id', description: 'Notification UUID' })
	async markAsRead(
		@Param('id', ParseUUIDPipe) id: string,
		@Req() request: RequestWithUser,
	) {
		await this.notificationsService.markAsRead(id, request.user.id);
		return { success: true };
	}

	@Patch('read-all')
	@ApiSuccessMessage('NOTIFICATIONS_READ_ALL')
	@ApiOperation({ summary: 'Mark all notifications as read' })
	async markAllAsRead(@Req() request: RequestWithUser) {
		await this.notificationsService.markAllAsRead(request.user.id);
		return { success: true };
	}

	@Delete(':id')
	@ApiOperation({ summary: 'Delete a notification' })
	@ApiParam({ name: 'id', description: 'Notification UUID' })
	async remove(
		@Param('id', ParseUUIDPipe) id: string,
		@Req() request: RequestWithUser,
	) {
		await this.notificationsService.remove(id, request.user.id);
		return { success: true };
	}
}
