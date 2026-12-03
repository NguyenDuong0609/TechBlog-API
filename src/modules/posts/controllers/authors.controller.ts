import {
	ClassSerializerInterceptor,
	Controller,
	Get,
	Param,
	Query,
	UseInterceptors,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';
import { PostsService } from '../services/posts.service';

@Controller('authors')
@ApiTags('authors')
@UseInterceptors(ClassSerializerInterceptor)
export class AuthorsController {
	constructor(private readonly postsService: PostsService) {}

	@Get(':identifier')
	@ApiOperation({
		summary: 'Get public author profile and published posts by ID or username',
	})
	@ApiParam({ name: 'identifier', description: 'Author UUID or username' })
	@ApiQuery({ name: 'offset', required: false, example: 0 })
	@ApiQuery({ name: 'limit', required: false, example: 10 })
	async getAuthorProfile(
		@Param('identifier') identifier: string,
		@Query('offset') offset?: string,
		@Query('limit') limit?: string,
	) {
		const parsedOffset = offset ? parseInt(offset, 10) : 0;
		const parsedLimit = limit ? parseInt(limit, 10) : 10;
		return this.postsService.getPublicAuthorProfile(
			identifier,
			Number.isNaN(parsedOffset) ? 0 : parsedOffset,
			Number.isNaN(parsedLimit) ? 10 : parsedLimit,
		);
	}
}
