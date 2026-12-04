export type AdminManifestMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export interface AdminManifestEndpointContract {
	method: AdminManifestMethod;
	path: string;
	paginated?: boolean;
}

interface AdminManifestModuleContract {
	version?: number;
	endpoints: readonly AdminManifestEndpointContract[];
}

export const ADMIN_MANIFEST_PROJECT = 'techblog';

export const MODULE_CONTRACTS = {
	users: {
		version: 1,
		endpoints: [
			{ method: 'GET', path: '/users?offset=0&limit=1', paginated: true },
			{ method: 'POST', path: '/users' },
			{ method: 'GET', path: '/users/me' },
			{ method: 'PATCH', path: '/users/me' },
			{ method: 'GET', path: '/users/:userId' },
			{ method: 'PATCH', path: '/users/:userId' },
			{ method: 'DELETE', path: '/users/:userId' },
			{ method: 'PATCH', path: '/users/:userId/role' },
			{ method: 'PATCH', path: '/users/:userId/status' },
		],
	},
	rbac: {
		version: 1,
		endpoints: [
			{
				method: 'GET',
				path: '/user-roles?offset=0&limit=100',
				paginated: true,
			},
			{ method: 'POST', path: '/user-roles' },
			{ method: 'PATCH', path: '/user-roles/:roleId' },
			{ method: 'DELETE', path: '/user-roles/:roleId' },
			{
				method: 'GET',
				path: '/permissions?offset=0&limit=100',
				paginated: true,
			},
			{
				method: 'GET',
				path: '/permissions/roles?offset=0&limit=100',
				paginated: true,
			},
			{ method: 'PUT', path: '/permissions/roles/:roleId' },
			{
				method: 'GET',
				path: '/audit/events?limit=50&offset=0',
				paginated: true,
			},
		],
	},
	profile: {
		version: 1,
		endpoints: [
			{ method: 'GET', path: '/users/me' },
			{ method: 'PATCH', path: '/users/me' },
		],
	},
	settings: {
		version: 1,
		endpoints: [
			{ method: 'GET', path: '/settings' },
			{ method: 'GET', path: '/settings/site_name' },
			{ method: 'PUT', path: '/settings/:key' },
		],
	},
	dashboard: {
		endpoints: [
			{ method: 'GET', path: '/dashboard/stats' },
			{ method: 'GET', path: '/dashboard/top-posts?limit=1' },
		],
	},
	posts: {
		endpoints: [
			{ method: 'GET', path: '/posts/admin?offset=0&limit=1', paginated: true },
			{ method: 'GET', path: '/posts/admin/pending-count' },
			{ method: 'POST', path: '/posts' },
			{ method: 'PATCH', path: '/posts/:postId' },
			{ method: 'DELETE', path: '/posts/:postId' },
		],
	},
	'shadcn-posts': {
		endpoints: [
			{ method: 'GET', path: '/posts/admin?offset=0&limit=1', paginated: true },
			{ method: 'POST', path: '/posts' },
			{ method: 'PATCH', path: '/posts/:postId' },
			{ method: 'DELETE', path: '/posts/:postId' },
		],
	},
	series: {
		endpoints: [
			{ method: 'GET', path: '/series?offset=0&limit=1', paginated: true },
			{ method: 'POST', path: '/series' },
			{ method: 'PATCH', path: '/series/:seriesId' },
			{ method: 'DELETE', path: '/series/:seriesId' },
		],
	},
	categories: {
		endpoints: [
			{ method: 'GET', path: '/categories?offset=0&limit=1', paginated: true },
			{ method: 'POST', path: '/categories' },
			{ method: 'PATCH', path: '/categories/:categoryId' },
			{ method: 'DELETE', path: '/categories/:categoryId' },
		],
	},
	tags: {
		endpoints: [
			{ method: 'GET', path: '/tags?offset=0&limit=1', paginated: true },
			{ method: 'GET', path: '/tags/popular?limit=1' },
			{ method: 'POST', path: '/tags' },
			{ method: 'PATCH', path: '/tags/:tagId' },
			{ method: 'DELETE', path: '/tags/:tagId' },
		],
	},
	comments: {
		endpoints: [
			{
				method: 'GET',
				path: '/comments/posts/:postId/tree?offset=0&limit=1',
			},
			{ method: 'GET', path: '/comments/:commentId/ancestors' },
			{ method: 'GET', path: '/comments/:commentId/descendants' },
			{ method: 'PATCH', path: '/comments/:commentId/hide' },
			{ method: 'PATCH', path: '/comments/:commentId/unhide' },
		],
	},
	analytics: {
		endpoints: [
			{ method: 'GET', path: '/dashboard/stats' },
			{ method: 'GET', path: '/dashboard/top-posts?limit=1' },
		],
	},
	'system-settings': {
		endpoints: [
			{ method: 'GET', path: '/settings' },
			{ method: 'GET', path: '/settings/site_name' },
			{ method: 'PUT', path: '/settings/:key' },
		],
	},
} as const satisfies Record<string, AdminManifestModuleContract>;

export const ADMIN_MANIFEST_MODULES = Object.entries(MODULE_CONTRACTS).map(
	([key, contract]) => ({
		key,
		...('version' in contract ? { version: contract.version } : {}),
	}),
);
