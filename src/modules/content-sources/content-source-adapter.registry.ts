import { BadRequestException, Injectable } from '@nestjs/common';
import {
	ContentSourceProvider,
	ContentSourceAdapter,
} from './content-source.types';
import { VibloAdapter } from './adapters/viblo.adapter';

@Injectable()
export class ContentSourceAdapterRegistry {
	private readonly adapters: Map<ContentSourceProvider, ContentSourceAdapter>;

	constructor(vibloAdapter: VibloAdapter) {
		this.adapters = new Map([[ContentSourceProvider.VIBLO, vibloAdapter]]);
	}

	get(provider: ContentSourceProvider): ContentSourceAdapter {
		const adapter = this.adapters.get(provider);
		if (!adapter) {
			throw new BadRequestException(
				`No content-source adapter is registered for ${provider}`,
			);
		}
		return adapter;
	}
}
