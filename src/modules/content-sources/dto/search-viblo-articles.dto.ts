import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
	IsDateString,
	IsInt,
	IsOptional,
	IsString,
	Matches,
	Max,
	MaxLength,
	Min,
	MinLength,
} from 'class-validator';

export class SearchVibloArticlesDto {
	@ApiProperty({
		example: 'redis cache',
		description: 'Searches Google-indexed posts under viblo.asia/p.',
	})
	@IsString()
	@MinLength(1)
	@MaxLength(100)
	@Matches(/\S/)
	q!: string;

	@ApiPropertyOptional({ example: 'Cloud Server' })
	@IsOptional()
	@IsString()
	@MaxLength(100)
	author?: string;

	@ApiPropertyOptional({
		example: '2026-01-01T00:00:00.000Z',
		description: 'Include articles published on or after this timestamp.',
	})
	@IsOptional()
	@IsDateString()
	publishedAfter?: string;

	@ApiPropertyOptional({
		example: '2026-12-31T23:59:59.000Z',
		description: 'Include articles published on or before this timestamp.',
	})
	@IsOptional()
	@IsDateString()
	publishedBefore?: string;

	@ApiPropertyOptional({ minimum: 0, default: 0 })
	@IsOptional()
	@Type(() => Number)
	@IsInt()
	@Min(0)
	@Max(39)
	offset = 0;

	@ApiPropertyOptional({ minimum: 1, maximum: 40, default: 20 })
	@IsOptional()
	@Type(() => Number)
	@IsInt()
	@Min(1)
	@Max(40)
	limit = 20;
}
