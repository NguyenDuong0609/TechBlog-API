import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
	IsBoolean,
	IsEnum,
	IsObject,
	IsOptional,
	IsString,
	MaxLength,
	MinLength,
	ValidateNested,
} from 'class-validator';
import { ContentSourceProvider } from '../content-source.types';
import { ContentSourceFiltersDto } from './content-source-filters.dto';

export class CreateContentSourceDto {
	@ApiProperty({ example: 'Viblo Redis articles' })
	@IsString()
	@MinLength(2)
	@MaxLength(100)
	name: string;

	@ApiProperty({
		enum: ContentSourceProvider,
		example: ContentSourceProvider.VIBLO,
	})
	@IsEnum(ContentSourceProvider)
	provider: ContentSourceProvider;

	@ApiPropertyOptional({
		example: '0 */6 * * *',
		description:
			'Optional five-field cron expression. When omitted, this source is manual-only.',
	})
	@IsOptional()
	@IsString()
	@MaxLength(100)
	cronPattern?: string | null;

	@ApiPropertyOptional({ default: true })
	@IsOptional()
	@IsBoolean()
	enabled?: boolean;

	@ApiPropertyOptional({ type: ContentSourceFiltersDto })
	@IsOptional()
	@IsObject()
	@ValidateNested()
	@Type(() => ContentSourceFiltersDto)
	filters?: ContentSourceFiltersDto;
}
