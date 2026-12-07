import {
	Body,
	ClassSerializerInterceptor,
	Controller,
	Param,
	Put,
	UseGuards,
	UseInterceptors,
} from '@nestjs/common';
import {
	ApiBearerAuth,
	ApiOperation,
	ApiParam,
	ApiTags,
} from '@nestjs/swagger';
import { SettingsService } from '../services/settings.service';
import { UpdateSettingDto } from '../dto/update-setting.dto';
import { JwtAccessTokenGuard } from '@modules/auth/guards/jwt-access-token.guard';
import { RolesGuard } from '@modules/auth/guards/roles.guard';
import { Roles } from 'src/decorators/roles.decorator';
import { USER_ROLE } from '@modules/user-roles/entities/user-role.entity';

@Controller('admin/settings')
@ApiTags('Admin Settings')
@ApiBearerAuth('token')
@UseGuards(JwtAccessTokenGuard, RolesGuard)
@Roles(USER_ROLE.ADMIN)
@UseInterceptors(ClassSerializerInterceptor)
export class AdminSettingsController {
	constructor(private readonly settingsService: SettingsService) {}

	@Put(':key')
	@ApiOperation({ summary: 'Admin create or update setting by key' })
	@ApiParam({ name: 'key', description: 'Setting key string' })
	async upsert(@Param('key') key: string, @Body() dto: UpdateSettingDto) {
		return this.settingsService.upsert(key, dto);
	}
}
