import {
	Body,
	ClassSerializerInterceptor,
	Controller,
	Delete,
	Param,
	ParseUUIDPipe,
	Patch,
	Post,
	UseGuards,
	UseInterceptors,
} from '@nestjs/common';
import {
	ApiBearerAuth,
	ApiOperation,
	ApiParam,
	ApiTags,
	ApiBody,
} from '@nestjs/swagger';
import { TopicsService } from './topics.service';
import { CreateTopicDto } from './dto/create-topic.dto';
import { UpdateTopicDto } from './dto/update-topic.dto';
import { JwtAccessTokenGuard } from '@modules/auth/guards/jwt-access-token.guard';
import { RolesGuard } from '@modules/auth/guards/roles.guard';
import { Roles } from 'src/decorators/roles.decorator';
import { USER_ROLE } from '@modules/user-roles/entities/user-role.entity';
import { ApiSuccessMessage } from 'src/decorators/api-success-message.decorator';

@Controller('admin/topics')
@ApiTags('Admin Topics')
@ApiBearerAuth('token')
@UseGuards(JwtAccessTokenGuard, RolesGuard)
@Roles(USER_ROLE.ADMIN)
@UseInterceptors(ClassSerializerInterceptor)
export class AdminTopicsController {
	constructor(private readonly topicsService: TopicsService) {}

	@Post()
	@ApiSuccessMessage('TOPIC_CREATED')
	@ApiOperation({
		summary: 'Admin create topic',
	})
	@ApiBody({
		type: CreateTopicDto,
		examples: {
			topic_1: {
				value: {
					name: 'English Vocabulary',
					description:
						'Common English words and phrases for everyday conversations',
				} as CreateTopicDto,
			},
			topic_2: {
				value: {
					name: 'Business English',
					description: 'Professional business terminology and expressions',
				} as CreateTopicDto,
			},
		},
	})
	create(@Body() createTopicDto: CreateTopicDto) {
		return this.topicsService.create(createTopicDto);
	}

	@Patch(':id')
	@ApiSuccessMessage('TOPIC_UPDATED')
	@ApiParam({
		name: 'id',
		example: 'c3f68744-8d48-43bf-939e-4e6ad9d7e35b',
		description: 'Topic UUID',
	})
	update(
		@Param('id', ParseUUIDPipe) id: string,
		@Body() updateTopicDto: UpdateTopicDto,
	) {
		return this.topicsService.update(id, updateTopicDto);
	}

	@Delete(':id')
	@ApiSuccessMessage('TOPIC_DELETED')
	@ApiParam({
		name: 'id',
		example: 'c3f68744-8d48-43bf-939e-4e6ad9d7e35b',
		description: 'Topic UUID',
	})
	remove(@Param('id', ParseUUIDPipe) id: string) {
		return this.topicsService.remove(id);
	}
}
