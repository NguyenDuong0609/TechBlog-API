import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import {
	CONTENT_SOURCE_QUEUE,
	REFRESH_CONTENT_SOURCE_JOB,
} from '../content-sources.constants';
import { ContentSourcesService } from '../content-sources.service';

@Processor(CONTENT_SOURCE_QUEUE, { concurrency: 2 })
export class ContentSourceProcessor extends WorkerHost {
	constructor(private readonly contentSourcesService: ContentSourcesService) {
		super();
	}

	async process(job: Job<{ sourceId: string }>): Promise<number> {
		if (job.name !== REFRESH_CONTENT_SOURCE_JOB) {
			throw new Error(`Unsupported content source job: ${job.name}`);
		}

		return this.contentSourcesService.refreshSource(job.data.sourceId);
	}
}
