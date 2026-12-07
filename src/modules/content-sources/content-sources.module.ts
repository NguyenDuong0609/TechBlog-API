import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { BullBoardModule } from '@bull-board/nestjs';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PostsModule } from '@modules/posts/posts.module';
import { QueueModule } from '@modules/queue/queue.module';
import { ContentSourcesController } from './content-sources.controller';
import { ContentSourcesService } from './content-sources.service';
import { ContentSourceProcessor } from './processors/content-source.processor';
import { ContentSource } from './entities/content-source.entity';
import { ExternalArticle } from './entities/external-article.entity';
import { VibloAdapter } from './adapters/viblo.adapter';
import { ContentSourceAdapterRegistry } from './content-source-adapter.registry';
import { CONTENT_SOURCE_QUEUE } from './content-sources.constants';

@Module({
	imports: [
		TypeOrmModule.forFeature([ContentSource, ExternalArticle]),
		BullModule.registerQueue({ name: CONTENT_SOURCE_QUEUE }),
		BullBoardModule.forFeature({
			name: CONTENT_SOURCE_QUEUE,
			adapter: BullMQAdapter,
		}),
		QueueModule,
		PostsModule,
	],
	controllers: [ContentSourcesController],
	providers: [
		ContentSourcesService,
		ContentSourceProcessor,
		VibloAdapter,
		ContentSourceAdapterRegistry,
	],
	exports: [ContentSourcesService],
})
export class ContentSourcesModule {}
