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
		const modules = ADMIN_MANIFEST_MODULES.filter(
			({ key }) =>
				key !== 'comments' || this.config.get<boolean>('features.comments'),
		);

		return {
			project: ADMIN_MANIFEST_PROJECT,
			modules,
		};
	}
}
