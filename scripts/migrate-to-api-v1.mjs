// One-off migration: rewrite Postman collection + openapi.json snapshot
// to the new /api/v1 prefix and /api/v1/admin/* route layout.
import { readFile, writeFile } from 'node:fs/promises';

const ADMIN_RESOURCES = new Set([
	'audit',
	'queues',
	'user-roles',
	'permissions',
	'content-sources',
]);
const POST_ADMIN_ACTIONS = new Set([
	'publish',
	'approve',
	'reject',
	'schedule',
	'cancel-schedule',
]);

function transformSegments(s, method) {
	if (!s.length) return s;
	if (ADMIN_RESOURCES.has(s[0])) return ['admin', ...s];

	if (s[0] === 'posts') {
		if (s[1] === 'admin') return ['admin', 'posts', ...s.slice(2)];
		if (s[2] && POST_ADMIN_ACTIONS.has(s[2]))
			return ['admin', 'posts', s[1], s[2]];
		return s;
	}

	if (s[0] === 'users') {
		if (s[1] === 'me') return s;
		if (s[1] === 'student-cards') return ['admin', 'users', ...s.slice(1)];
		if (s[2] === 'role' || s[2] === 'status')
			return ['admin', 'users', ...s.slice(1)];
		if (s.length === 1) {
			if (method === 'POST' || method === 'GET') return ['admin', 'users'];
			return s;
		}
		if (s.length === 2 && method === 'DELETE')
			return ['admin', 'users', s[1]];
		return s;
	}

	if (s[0] === 'categories') {
		if (s.length === 1 && method === 'POST') return ['admin', 'categories'];
		if (s.length === 2 && (method === 'PATCH' || method === 'DELETE'))
			return ['admin', 'categories', s[1]];
		return s;
	}

	if (s[0] === 'tags') {
		if (s.length === 2 && (method === 'PATCH' || method === 'DELETE'))
			return ['admin', 'tags', s[1]];
		return s;
	}

	if (s[0] === 'comments') {
		if (
			(s[2] === 'hide' || s[2] === 'unhide') &&
			(method === 'POST' || method === 'PATCH')
		)
			return ['admin', 'comments', s[1], s[2]];
		return s;
	}

	if (s[0] === 'settings') {
		if (s.length === 2 && method === 'PUT')
			return ['admin', 'settings', s[1]];
		return s;
	}

	return s;
}

// ---------- Postman collection ----------
const collectionPath = 'postman_blog_technical_collection.json';
const collection = JSON.parse(await readFile(collectionPath, 'utf8'));
let postmanCount = 0;

function walkItems(items) {
	for (const item of items) {
		if (item.item) walkItems(item.item);
		if (item.request?.url && Array.isArray(item.request.url.path)) {
			const url = item.request.url;
			const method = (item.request.method || 'GET').toUpperCase();
			const segs = transformSegments(url.path, method);
			url.path = ['api', 'v1', ...segs];
			if (typeof url.raw === 'string') {
				const query = url.raw.includes('?')
					? url.raw.slice(url.raw.indexOf('?'))
					: '';
				url.raw = `{{baseUrl}}/${url.path.join('/')}${query}`;
			}
			postmanCount++;
		}
	}
}
walkItems(collection.item);
await writeFile(collectionPath, JSON.stringify(collection, null, '\t') + '\n');
console.log(`postman: rewrote ${postmanCount} requests`);

// ---------- openapi.json snapshot ----------
const openapiPath = 'openapi.json';
const openapi = JSON.parse(await readFile(openapiPath, 'utf8'));
const newPaths = {};
let openapiCount = 0;

for (const [path, ops] of Object.entries(openapi.paths || {})) {
	const segs = path.split('/').filter(Boolean);
	for (const [method, op] of Object.entries(ops)) {
		const m = method.toUpperCase();
		const next = transformSegments(segs, m);
		const newPath = '/' + ['api', 'v1', ...next].join('/');
		(newPaths[newPath] ||= {})[method] = op;
		openapiCount++;
	}
}
openapi.paths = newPaths;
await writeFile(openapiPath, JSON.stringify(openapi, null, 2) + '\n');
console.log(`openapi: rewrote ${openapiCount} operations`);
