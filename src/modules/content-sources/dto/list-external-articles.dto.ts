import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { ExternalArticleStatus } from '../content-source.types';

export class ListExternalArticlesDto {
	@ApiPropertyOptional({ enum: ExternalArticleStatus })
	@IsOptional()
	@IsEnum(ExternalArticleStatus)
	status?: ExternalArticleStatus;

	@ApiPropertyOptional({ minimum: 0, default: 0 })
	@IsOptional()
	@Type(() => Number)
	@IsInt()
	@Min(0)
	offset = 0;

	@ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
	@IsOptional()
	@Type(() => Number)
	@IsInt()
	@Min(1)
	@Max(100)
	limit = 20;
}
