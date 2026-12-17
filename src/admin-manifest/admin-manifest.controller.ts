import { Controller, Get, Header } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from 'src/decorators/auth.decorator';
import {
	ADMIN_MANIFEST_MODULES,
	ADMIN_MANIFEST_PROJECT,
} from './admin-manifest.constants';

@ApiTags('admin manifest')
@Controller('admin')
export class AdminManifestController {
	constructor(private readonly config: ConfigService) {}

	@Get('manifest')
	@Public()
	@Header('Cache-Control', 'no-store')
	@ApiOperation({ summary: 'List modules supported by this API' })
	getManifest() {
		const modules = ADMIN_MANIFEST_MODULES.filter(({ key }) => {
			if (key === 'comments') {
				return this.config.get<boolean>('features.comments');
			}
			if (key === 'topics') {
				return this.config.get<boolean>('features.topics');
			}
			if (key === 'collections') {
				return this.config.get<boolean>('features.collections');
			}
			if (key === 'flash-cards') {
				return (
					this.config.get<boolean>('features.flashCards') ||
					this.config.get<boolean>('features.flashCardStates')
				);
			}
			if (key === 'checkin') {
				return this.config.get<boolean>('features.checkin');
			}
			return true;
		});

		return {
			project: ADMIN_MANIFEST_PROJECT,
			modules,
		};
	}
}
