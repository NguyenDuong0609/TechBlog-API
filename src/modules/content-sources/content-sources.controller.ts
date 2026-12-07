import {
	Body,
	Controller,
	Delete,
	Get,
	Param,
	ParseUUIDPipe,
	Patch,
	Post,
	Query,
	Req,
	UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
	ApiBearerAuth,
	ApiOperation,
	ApiParam,
	ApiTags,
} from '@nestjs/swagger';
import { RequestWithUser } from 'src/types/requests.type';
import { USER_ROLE } from '@modules/user-roles/entities/user-role.entity';
import { JwtAccessTokenGuard } from '@modules/auth/guards/jwt-access-token.guard';
import { RolesGuard } from '@modules/auth/guards/roles.guard';
import { Roles } from 'src/decorators/roles.decorator';
import { ContentSourcesService } from './content-sources.service';
import { CreateContentSourceDto } from './dto/create-content-source.dto';
import { UpdateContentSourceDto } from './dto/update-content-source.dto';
import { SearchVibloArticlesDto } from './dto/search-viblo-articles.dto';
import { ImportVibloArticleDto } from './dto/import-viblo-article.dto';
import { ListExternalArticlesDto } from './dto/list-external-articles.dto';

@ApiTags('content sources')
@ApiBearerAuth('token')
@Controller('admin/content-sources')
@UseGuards(JwtAccessTokenGuard, RolesGuard)
@Roles(USER_ROLE.ADMIN)
export class ContentSourcesController {
	constructor(private readonly contentSourcesService: ContentSourcesService) {}

	@Get('viblo/search')
	@Throttle({ default: { limit: 20, ttl: 60_000 } })
	@ApiOperation({
		summary: 'Search and preview Viblo articles',
		description:
			'Searches Google-indexed Viblo posts by keyword and returns metadata previews. Requires Google Programmable Search credentials and does not fetch full article content.',
	})
	async searchViblo(@Query() query: SearchVibloArticlesDto) {
		return this.contentSourcesService.searchViblo(query);
	}

	@Post('viblo/import')
	@Throttle({ default: { limit: 10, ttl: 60_000 } })
	@ApiOperation({
		summary: 'Confirm and import one selected Viblo article',
		description:
			'Fetches full content only after this explicit confirmation and stores it in the external article review area.',
	})
	async importViblo(@Body() dto: ImportVibloArticleDto) {
		return this.contentSourcesService.importSelectedVibloArticle(dto);
	}

	@Get('articles')
	@ApiOperation({ summary: 'List discovered and imported external articles' })
	async listArticles(@Query() query: ListExternalArticlesDto) {
		return this.contentSourcesService.listArticles(query);
	}

	@Get('articles/:articleId')
	@ApiOperation({
		summary: 'Get an external article including imported content',
	})
	@ApiParam({ name: 'articleId', description: 'External article UUID' })
	async getArticle(@Param('articleId', ParseUUIDPipe) articleId: string) {
		return this.contentSourcesService.getArticle(articleId);
	}

	@Post('articles/:articleId/create-draft')
	@ApiOperation({
		summary: 'Create a local DRAFT post from an imported external article',
	})
	async createDraft(
		@Param('articleId', ParseUUIDPipe) articleId: string,
		@Req() request: RequestWithUser,
	) {
		return this.contentSourcesService.createDraftFromArticle(
			articleId,
			request.user.id,
		);
	}

	@Get('jobs/:jobId')
	@ApiOperation({ summary: 'Get a content source refresh job status' })
	async getJobStatus(@Param('jobId') jobId: string) {
		return this.contentSourcesService.getRefreshJobStatus(jobId);
	}

	@Get()
	@ApiOperation({ summary: 'List configured content sources and schedules' })
	async listSources() {
		return this.contentSourcesService.listSources();
	}

	@Post()
	@ApiOperation({
		summary: 'Create a content source and optional cron schedule',
	})
	async createSource(@Body() dto: CreateContentSourceDto) {
		return this.contentSourcesService.createSource(dto);
	}

	@Patch(':id')
	@ApiOperation({ summary: 'Update a content source or cron schedule' })
	@ApiParam({ name: 'id', description: 'Content source UUID' })
	async updateSource(
		@Param('id', ParseUUIDPipe) id: string,
		@Body() dto: UpdateContentSourceDto,
	) {
		return this.contentSourcesService.updateSource(id, dto);
	}

	@Delete(':id')
	@ApiOperation({ summary: 'Delete a content source and disable its schedule' })
	@ApiParam({ name: 'id', description: 'Content source UUID' })
	async deleteSource(@Param('id', ParseUUIDPipe) id: string) {
		await this.contentSourcesService.deleteSource(id);
	}

	@Post(':id/refresh')
	@Throttle({ default: { limit: 5, ttl: 60_000 } })
	@ApiOperation({
		summary: 'Queue an on-demand metadata refresh for a content source',
	})
	@ApiParam({ name: 'id', description: 'Content source UUID' })
	async refreshSource(@Param('id', ParseUUIDPipe) id: string) {
		return { jobId: await this.contentSourcesService.enqueueRefresh(id) };
	}

	@Get(':id/articles')
	@ApiOperation({ summary: 'List articles discovered by a content source' })
	@ApiParam({ name: 'id', description: 'Content source UUID' })
	async listSourceArticles(
		@Param('id', ParseUUIDPipe) id: string,
		@Query() query: ListExternalArticlesDto,
	) {
		return this.contentSourcesService.listArticles(query, id);
	}
}
