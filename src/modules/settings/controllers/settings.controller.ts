import {
	ClassSerializerInterceptor,
	Controller,
	Get,
	Param,
	Req,
	UseInterceptors,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { SettingsService } from '../services/settings.service';
import { USER_ROLE } from '@modules/user-roles/entities/user-role.entity';

@Controller('settings')
@ApiTags('settings')
@UseInterceptors(ClassSerializerInterceptor)
export class SettingsController {
	constructor(private readonly settingsService: SettingsService) {}

	@Get()
	@ApiOperation({
		summary: 'Get list of system settings (public for guests, all for admin)',
	})
	async getAll(@Req() request: any) {
		const isAdmin =
			request?.user?.role?.name === USER_ROLE.ADMIN ||
			request?.user?.role === USER_ROLE.ADMIN;
		return this.settingsService.getAll(isAdmin);
	}

	@Get(':key')
	@ApiOperation({ summary: 'Get single setting by key' })
	@ApiParam({ name: 'key', description: 'Setting key string' })
	async getByKey(@Param('key') key: string, @Req() request: any) {
		const isAdmin =
			request?.user?.role?.name === USER_ROLE.ADMIN ||
			request?.user?.role === USER_ROLE.ADMIN;
		return this.settingsService.getByKey(key, isAdmin);
	}
}
