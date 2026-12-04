import { Module } from '@nestjs/common';
import { AdminManifestController } from './admin-manifest.controller';

@Module({
	controllers: [AdminManifestController],
})
export class AdminManifestModule {}
