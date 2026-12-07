import {
	Controller,
	Get,
	Param,
	ParseUUIDPipe,
	UseInterceptors,
	ClassSerializerInterceptor,
} from '@nestjs/common';
import { TopicsService } from './topics.service';
import { Public } from 'src/decorators/auth.decorator';
import { ApiParam, ApiTags } from '@nestjs/swagger';
import { FeatureFlag } from '../../decorators/feature-flag.decorator';

@Controller('topics')
@FeatureFlag('topics')
@ApiTags('topics')
@UseInterceptors(ClassSerializerInterceptor)
export class TopicsController {
	constructor(private readonly topicsService: TopicsService) {}

	@Get()
	@Public()
	findAll() {
		return this.topicsService.findAll();
	}

	@Get(':id')
	@ApiParam({
		name: 'id',
		example: 'c3f68744-8d48-43bf-939e-4e6ad9d7e35b',
		description: 'Topic UUID',
	})
	findOne(@Param('id', ParseUUIDPipe) id: string) {
		return this.topicsService.findOne(id);
	}
}
