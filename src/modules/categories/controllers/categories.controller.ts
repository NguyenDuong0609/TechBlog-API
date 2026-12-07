import {
	ClassSerializerInterceptor,
	Controller,
	Get,
	Param,
	Query,
	UseInterceptors,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { CategoriesService } from '../services/categories.service';
import { ParsePaginationPipe } from '@modules/shared/base/pipes/parse-pagination.pipe';

@Controller('categories')
@ApiTags('categories')
@UseInterceptors(ClassSerializerInterceptor)
export class CategoriesController {
	constructor(private readonly categoriesService: CategoriesService) {}

	@Get()
	@ApiOperation({
		summary: 'Get all categories (Public)',
		description: 'Returns list of published categories with post counts',
	})
	async findAll(
		@Query(
			'offset',
			new ParsePaginationPipe({
				defaultValue: 0,
				minimum: 0,
				maximum: 1_000_000,
			}),
		)
		offset: number,
		@Query(
			'limit',
			new ParsePaginationPipe({ defaultValue: 50, minimum: 1, maximum: 100 }),
		)
		limit: number,
	) {
		return this.categoriesService.findAll({
			skip: offset,
			take: limit,
			order: { postCount: 'DESC', name: 'ASC' },
		});
	}

	@Get(':slug')
	@ApiOperation({
		summary: 'Get category detail by slug or UUID (Public)',
	})
	@ApiParam({
		name: 'slug',
		example: 'backend-development',
		description: 'Category slug or UUID',
	})
	async findBySlug(@Param('slug') slug: string) {
		return this.categoriesService.findByIdOrSlug(slug);
	}
}
