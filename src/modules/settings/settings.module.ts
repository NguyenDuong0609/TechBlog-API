import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Setting } from './entities/setting.entity';
import { SettingsService } from './services/settings.service';
import { SettingsController } from './controllers/settings.controller';
import { AdminSettingsController } from './controllers/admin-settings.controller';

@Module({
	imports: [TypeOrmModule.forFeature([Setting])],
	controllers: [SettingsController, AdminSettingsController],
	providers: [SettingsService],
	exports: [SettingsService],
})
export class SettingsModule {}
