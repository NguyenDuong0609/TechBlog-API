import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsString, MaxLength } from 'class-validator';

export class ContentSourceFiltersDto {
	@ApiPropertyOptional({ example: 'nestjs' })
	@IsOptional()
	@IsString()
	@MaxLength(100)
	q?: string;

	@ApiPropertyOptional({ example: 'Cloud Server' })
	@IsOptional()
	@IsString()
	@MaxLength(100)
	author?: string;

	@ApiPropertyOptional({ example: '2026-01-01T00:00:00.000Z' })
	@IsOptional()
	@IsDateString()
	publishedAfter?: string;

	@ApiPropertyOptional({ example: '2026-12-31T23:59:59.000Z' })
	@IsOptional()
	@IsDateString()
	publishedBefore?: string;
}
