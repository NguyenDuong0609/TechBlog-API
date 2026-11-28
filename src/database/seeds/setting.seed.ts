import { DataSource } from 'typeorm';
import { Setting } from '../../modules/settings/entities/setting.entity';

export async function seedSettings(dataSource: DataSource): Promise<void> {
	const settingRepo = dataSource.getRepository(Setting);

	const defaults = [
		{
			key: 'site_name',
			value: 'NestJS Blog Technical Platform',
			description: 'Default site title and branding',
			isPublic: true,
		},
		{
			key: 'require_approval',
			value: 'false',
			description: 'Require administrator approval before posts become public',
			isPublic: false,
		},
	];

	for (const item of defaults) {
		const existing = await settingRepo.findOneBy({ key: item.key });
		if (!existing) {
			const setting = settingRepo.create(item);
			await settingRepo.save(setting);
		}
	}
}

