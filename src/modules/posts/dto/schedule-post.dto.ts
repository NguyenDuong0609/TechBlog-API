import { ApiProperty } from '@nestjs/swagger';
import { IsDateString, IsNotEmpty } from 'class-validator';

export class SchedulePostDto {
	@ApiProperty({
		example: '2026-12-31T10:00:00.000Z',
		description: 'Future ISO-8601 timestamp when the post should be published',
	})
	@IsDateString()
	@IsNotEmpty()
	scheduledAt: string;
}
