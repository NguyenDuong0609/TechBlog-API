import { DataSource } from 'typeorm';
import { User } from '../../modules/users/entities/user.entity';
import { UserRole } from '../../modules/user-roles/entities/user-role.entity';
import { createContextLogger } from '../../configs/logger.config';

const logger = createContextLogger('UserSeed');

export async function seedUsers(dataSource: DataSource): Promise<void> {
	const userRepo = dataSource.getRepository(User);
	const roleRepo = dataSource.getRepository(UserRole);

	const adminRole = await roleRepo.findOne({ where: { name: 'Admin' } });
	const authorRole = await roleRepo.findOne({ where: { name: 'Author' } });

	const defaultUsers = [
		{
			email: 'admin@example.com',
			password: 'ExamplePass123!',
			username: 'admin_root',
			first_name: 'System',
			last_name: 'Admin',
			isEmailVerified: true,
			isActive: true,
			role: adminRole,
		},
		{
			email: 'author_test@example.com',
			password: 'Password123!',
			username: 'author_test',
			first_name: 'Author',
			last_name: 'Test',
			isEmailVerified: true,
			isActive: true,
			role: authorRole,
		},
	];

	for (const item of defaultUsers) {
		const existingUser = await userRepo.findOne({
			where: { email: item.email },
			relations: ['role'],
		});

		if (!existingUser) {
			const newUser = userRepo.create(item);
			await userRepo.save(newUser);
			logger.info({ email: item.email, role: item.role?.name }, 'Seeded user');
		} else {
			// Ensure role and active status are correct
			let updated = false;
			if (
				item.role &&
				(!existingUser.role || existingUser.role.id !== item.role.id)
			) {
				existingUser.role = item.role;
				updated = true;
			}
			if (!existingUser.isActive || !existingUser.isEmailVerified) {
				existingUser.isActive = true;
				existingUser.isEmailVerified = true;
				updated = true;
			}
			if (updated) {
				await userRepo.save(existingUser);
				logger.info({ email: item.email }, 'Updated existing user role/status');
			} else {
				logger.debug({ email: item.email }, 'User already exists');
			}
		}
	}
}
