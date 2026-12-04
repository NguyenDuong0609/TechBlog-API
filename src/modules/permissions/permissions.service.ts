import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { Permission } from './entities/permission.entity';
import { UserRole } from '../user-roles/entities/user-role.entity';
import { AppCacheService } from '@modules/shared/base/cache/app-cache.service';
import { AppCacheKeyBuilder } from '@modules/shared/base/cache/app-cache-key.builder';
import { FindAllResponse } from 'src/types/common.type';

const PERMISSIONS_CACHE_NAMESPACE = 'permissions';
const PERMISSIONS_CACHE_TTL_MS = 60_000;

@Injectable()
export class PermissionsService {
	constructor(
		@InjectRepository(Permission)
		private readonly permissions: Repository<Permission>,
		@InjectRepository(UserRole)
		private readonly roles: Repository<UserRole>,
		@Optional() private readonly cache?: AppCacheService,
	) {}

	list() {
		if (!this.cache) {
			return this.permissions.find({ order: { code: 'ASC' } });
		}
		return this.cache.getOrSet(
			PERMISSIONS_CACHE_NAMESPACE,
			AppCacheKeyBuilder.build({
				route: '/permissions',
				query: {},
			}),
			PERMISSIONS_CACHE_TTL_MS,
			() => this.permissions.find({ order: { code: 'ASC' } }),
			(val) => val,
		);
	}

	listPaginated(
		offset: number,
		limit: number,
	): Promise<FindAllResponse<Permission>> {
		const load = async (): Promise<FindAllResponse<Permission>> => {
			const [items, count] = await this.permissions.findAndCount({
				skip: offset,
				take: limit,
				order: { code: 'ASC' },
			});
			return { items, count };
		};
		if (!this.cache) return load();
		return this.cache.getOrSet(
			PERMISSIONS_CACHE_NAMESPACE,
			AppCacheKeyBuilder.build({
				route: '/permissions',
				query: { offset, limit },
			}),
			PERMISSIONS_CACHE_TTL_MS,
			load,
			(value) => value,
		);
	}

	listRoles() {
		if (!this.cache) {
			return this.roles.find({ order: { name: 'ASC' } });
		}
		return this.cache.getOrSet(
			PERMISSIONS_CACHE_NAMESPACE,
			AppCacheKeyBuilder.build({
				route: '/permissions/roles',
				query: {},
			}),
			PERMISSIONS_CACHE_TTL_MS,
			() => this.roles.find({ order: { name: 'ASC' } }),
			(val) => val,
		);
	}

	listRolesPaginated(
		offset: number,
		limit: number,
	): Promise<FindAllResponse<UserRole>> {
		const load = async (): Promise<FindAllResponse<UserRole>> => {
			const [items, count] = await this.roles.findAndCount({
				skip: offset,
				take: limit,
				order: { name: 'ASC' },
			});
			return { items, count };
		};
		if (!this.cache) return load();
		return this.cache.getOrSet(
			PERMISSIONS_CACHE_NAMESPACE,
			AppCacheKeyBuilder.build({
				route: '/permissions/roles',
				query: { offset, limit },
			}),
			PERMISSIONS_CACHE_TTL_MS,
			load,
			(value) => value,
		);
	}

	async replaceRolePermissions(
		roleId: string,
		codes: string[],
		manager?: EntityManager,
	): Promise<UserRole> {
		const roleRepository = manager?.getRepository(UserRole) ?? this.roles;
		const permissionRepository =
			manager?.getRepository(Permission) ?? this.permissions;
		const role = await roleRepository.findOne({ where: { id: roleId } });
		if (!role) throw new NotFoundException('Role not found');
		const permissions = codes.length
			? await permissionRepository.find({ where: { code: In(codes) } })
			: [];
		if (permissions.length !== new Set(codes).size) {
			throw new NotFoundException('One or more permission codes do not exist');
		}
		role.permissions = permissions;
		const saved = await roleRepository.save(role);
		await this.cache?.invalidate(PERMISSIONS_CACHE_NAMESPACE);
		await this.cache?.invalidate('user-roles');
		return saved;
	}

	async hasAll(roleId: string, requiredCodes: string[]): Promise<boolean> {
		if (requiredCodes.length === 0) return true;
		const role = await this.roles.findOne({
			where: { id: roleId },
			relations: { permissions: true },
		});
		if (!role) return false;
		const granted = new Set((role.permissions ?? []).map(({ code }) => code));
		return requiredCodes.every((code) => granted.has(code));
	}
}
