import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { NotificationType } from '@common/enums';

export class UpdateNotificationPreferenceDto {
	@ApiProperty({
		enum: NotificationType,
		example: NotificationType.NEW_POST_FROM_FOLLOWING,
	})
	@IsEnum(NotificationType)
	type: NotificationType;

	@ApiPropertyOptional({ example: true })
	@IsOptional()
	@IsBoolean()
	inAppEnabled?: boolean;

	@ApiPropertyOptional({ example: false })
	@IsOptional()
	@IsBoolean()
	emailEnabled?: boolean;
}
