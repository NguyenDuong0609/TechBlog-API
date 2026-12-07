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
			{
				method: 'GET',
				path: '/api/v1/admin/users?offset=0&limit=1',
				paginated: true,
			},
			{ method: 'POST', path: '/api/v1/admin/users' },
			{ method: 'GET', path: '/api/v1/users/me' },
			{ method: 'PATCH', path: '/api/v1/users/me' },
			{ method: 'GET', path: '/api/v1/users/:userId' },
			{ method: 'PATCH', path: '/api/v1/users/:userId' },
			{ method: 'DELETE', path: '/api/v1/admin/users/:userId' },
			{ method: 'PATCH', path: '/api/v1/admin/users/:userId/role' },
			{ method: 'PATCH', path: '/api/v1/admin/users/:userId/status' },
		],
	},
	rbac: {
		version: 1,
		endpoints: [
			{
				method: 'GET',
				path: '/api/v1/admin/user-roles?offset=0&limit=100',
				paginated: true,
			},
			{ method: 'POST', path: '/api/v1/admin/user-roles' },
			{ method: 'PATCH', path: '/api/v1/admin/user-roles/:roleId' },
			{ method: 'DELETE', path: '/api/v1/admin/user-roles/:roleId' },
			{
				method: 'GET',
				path: '/api/v1/admin/permissions?offset=0&limit=100',
				paginated: true,
			},
			{
				method: 'GET',
				path: '/api/v1/admin/permissions/roles?offset=0&limit=100',
				paginated: true,
			},
			{ method: 'PUT', path: '/api/v1/admin/permissions/roles/:roleId' },
			{
				method: 'GET',
				path: '/api/v1/admin/audit/events?limit=50&offset=0',
				paginated: true,
			},
		],
	},
	profile: {
		version: 1,
		endpoints: [
			{ method: 'GET', path: '/api/v1/users/me' },
			{ method: 'PATCH', path: '/api/v1/users/me' },
		],
	},
	settings: {
		version: 1,
		endpoints: [
			{ method: 'GET', path: '/api/v1/settings' },
			{ method: 'GET', path: '/api/v1/settings/site_name' },
			{ method: 'PUT', path: '/api/v1/admin/settings/:key' },
		],
	},
	dashboard: {
		endpoints: [
			{ method: 'GET', path: '/api/v1/dashboard/stats' },
			{ method: 'GET', path: '/api/v1/dashboard/top-posts?limit=1' },
		],
	},
	posts: {
		endpoints: [
			{
				method: 'GET',
				path: '/api/v1/admin/posts?offset=0&limit=1',
				paginated: true,
			},
			{ method: 'GET', path: '/api/v1/admin/posts/pending-count' },
			{ method: 'POST', path: '/api/v1/posts' },
			{ method: 'PATCH', path: '/api/v1/posts/:postId' },
			{ method: 'DELETE', path: '/api/v1/posts/:postId' },
		],
	},
	'shadcn-posts': {
		endpoints: [
			{
				method: 'GET',
				path: '/api/v1/admin/posts?offset=0&limit=1',
				paginated: true,
			},
			{ method: 'POST', path: '/api/v1/posts' },
			{ method: 'PATCH', path: '/api/v1/posts/:postId' },
			{ method: 'DELETE', path: '/api/v1/posts/:postId' },
		],
	},
	series: {
		endpoints: [
			{
				method: 'GET',
				path: '/api/v1/series?offset=0&limit=1',
				paginated: true,
			},
			{ method: 'POST', path: '/api/v1/series' },
			{ method: 'PATCH', path: '/api/v1/series/:seriesId' },
			{ method: 'DELETE', path: '/api/v1/series/:seriesId' },
		],
	},
	categories: {
		endpoints: [
			{
				method: 'GET',
				path: '/api/v1/categories?offset=0&limit=1',
				paginated: true,
			},
			{ method: 'POST', path: '/api/v1/admin/categories' },
			{ method: 'PATCH', path: '/api/v1/admin/categories/:categoryId' },
			{ method: 'DELETE', path: '/api/v1/admin/categories/:categoryId' },
		],
	},
	tags: {
		endpoints: [
			{
				method: 'GET',
				path: '/api/v1/tags?offset=0&limit=1',
				paginated: true,
			},
			{ method: 'GET', path: '/api/v1/tags/popular?limit=1' },
			{ method: 'POST', path: '/api/v1/tags' },
			{ method: 'PATCH', path: '/api/v1/admin/tags/:tagId' },
			{ method: 'DELETE', path: '/api/v1/admin/tags/:tagId' },
		],
	},
	comments: {
		endpoints: [
			{
				method: 'GET',
				path: '/api/v1/comments/posts/:postId/tree?offset=0&limit=1',
			},
			{ method: 'GET', path: '/api/v1/comments/:commentId/ancestors' },
			{ method: 'GET', path: '/api/v1/comments/:commentId/descendants' },
			{ method: 'PATCH', path: '/api/v1/admin/comments/:commentId/hide' },
			{ method: 'PATCH', path: '/api/v1/admin/comments/:commentId/unhide' },
		],
	},
	analytics: {
		endpoints: [
			{ method: 'GET', path: '/api/v1/dashboard/stats' },
			{ method: 'GET', path: '/api/v1/dashboard/top-posts?limit=1' },
		],
	},
	'system-settings': {
		endpoints: [
			{ method: 'GET', path: '/api/v1/settings' },
			{ method: 'GET', path: '/api/v1/settings/site_name' },
			{ method: 'PUT', path: '/api/v1/admin/settings/:key' },
		],
	},
} as const satisfies Record<string, AdminManifestModuleContract>;

export const ADMIN_MANIFEST_MODULES = Object.entries(MODULE_CONTRACTS).map(
	([key, contract]) => ({
		key,
		...('version' in contract ? { version: contract.version } : {}),
	}),
);
