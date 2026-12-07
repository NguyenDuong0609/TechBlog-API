import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { MODULE_CONTRACTS } from '../src/admin-manifest/admin-manifest.constants';

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? 'admin@example.com';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? 'ExamplePass123!';
const EMPTY_UUID = '00000000-0000-4000-8000-000000000000';

jest.setTimeout(60_000);

describe('Admin manifest (e2e)', () => {
	let app: INestApplication;
	let accessToken: string;

	beforeAll(async () => {
		const moduleFixture: TestingModule = await Test.createTestingModule({
			imports: [AppModule],
		}).compile();

		app = moduleFixture.createNestApplication();
		app.setGlobalPrefix('api/v1');
		await app.init();

		const loginResponse = await request(app.getHttpServer())
			.post('/api/v1/auth/sign-in')
			.timeout({ response: 15_000, deadline: 20_000 })
			.send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
		const loginData = unwrapResponse(loginResponse.body as unknown);
		if (
			![200, 201].includes(loginResponse.status) ||
			!isRecord(loginData) ||
			typeof loginData.access_token !== 'string'
		) {
			throw new Error(
				`Unable to sign in seeded admin (${ADMIN_EMAIL}); received HTTP ${loginResponse.status}`,
			);
		}
		accessToken = loginData.access_token;
	});

	afterAll(async () => {
		await app?.close();
	});

	it('serves a public, uncached TechBlog manifest with unique module keys', async () => {
		const response = await request(app.getHttpServer())
			.get('/api/v1/admin/manifest')
			.timeout({ response: 15_000, deadline: 20_000 })
			.expect(200);
		const manifest = unwrapResponse(response.body as unknown);

		expect(response.headers['cache-control']).toMatch(/no-store/i);
		expect(isRecord(manifest)).toBe(true);
		if (!isRecord(manifest)) return;

		expect(manifest.project).toBe('techblog');
		expect(Array.isArray(manifest.modules)).toBe(true);
		if (!Array.isArray(manifest.modules)) return;
		expect(manifest.modules.length).toBeGreaterThan(0);

		const keys = manifest.modules.flatMap((module) =>
			isRecord(module) && typeof module.key === 'string' ? [module.key] : [],
		);
		expect(keys).toHaveLength(manifest.modules.length);
		expect(new Set(keys).size).toBe(keys.length);
	});

	it('keeps every advertised module GET contract reachable for the seeded admin', async () => {
		const manifestResponse = await request(app.getHttpServer())
			.get('/api/v1/admin/manifest')
			.timeout({ response: 15_000, deadline: 20_000 })
			.expect(200);
		const manifest = unwrapResponse(manifestResponse.body as unknown);
		if (!isRecord(manifest) || !Array.isArray(manifest.modules)) {
			throw new Error('Manifest response has an invalid shape');
		}

		const currentUserResponse = await request(app.getHttpServer())
			.get('/api/v1/users/me')
			.set('Authorization', `Bearer ${accessToken}`)
			.timeout({ response: 15_000, deadline: 20_000 })
			.expect(200);
		const currentUser = unwrapResponse(currentUserResponse.body as unknown);
		if (!isRecord(currentUser) || typeof currentUser.id !== 'string') {
			throw new Error('Seeded admin profile did not include a user id');
		}

		const replacements: Record<string, string> = {
			userId: currentUser.id,
			postId: EMPTY_UUID,
			commentId: EMPTY_UUID,
			seriesId: EMPTY_UUID,
			categoryId: EMPTY_UUID,
			tagId: EMPTY_UUID,
			key: 'site_name',
		};
		const failures: string[] = [];

		for (const module of manifest.modules) {
			if (!isRecord(module) || typeof module.key !== 'string') {
				failures.push('Manifest contains an invalid module entry');
				continue;
			}
			if (!Object.prototype.hasOwnProperty.call(MODULE_CONTRACTS, module.key)) {
				failures.push(`${module.key}: no MODULE_CONTRACTS entry`);
				continue;
			}

			const moduleKey = module.key as keyof typeof MODULE_CONTRACTS;
			for (const endpoint of MODULE_CONTRACTS[moduleKey].endpoints) {
				if (endpoint.method !== 'GET') continue;

				const path = endpoint.path.replace(
					/:([A-Za-z]+)/g,
					(match, name: string) => replacements[name] ?? match,
				);
				const response = await request(app.getHttpServer())
					.get(path)
					.set('Authorization', `Bearer ${accessToken}`)
					.timeout({ response: 15_000, deadline: 20_000 });
				if (response.status < 200 || response.status >= 300) {
					failures.push(
						`${module.key} GET ${path} returned HTTP ${response.status}`,
					);
					continue;
				}

				if ('paginated' in endpoint && endpoint.paginated) {
					const data = unwrapResponse(response.body as unknown);
					if (
						!isRecord(data) ||
						!Array.isArray(data.items) ||
						typeof data.count !== 'number'
					) {
						failures.push(
							`${module.key} GET ${path} must return { items, count }`,
						);
					}
				}
			}
		}

		expect(failures).toEqual([]);
	});
});

function unwrapResponse(value: unknown): unknown {
	return isRecord(value) && 'data' in value ? value.data : value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
