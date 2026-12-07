// One-off codemod: rewrite endpoint paths in scripts/test-dev-apis.mjs
// to the new /api/v1 prefix and /api/v1/admin/* layout.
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
const SKIP = new Set(['health', 'metrics']);

function transformSegments(s, method) {
	if (!s.length) return s;
	if (SKIP.has(s[0])) return null; // stays unprefixed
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

const file = 'scripts/test-dev-apis.mjs';
let src = await readFile(file, 'utf8');
let count = 0;

src = src.replace(
	/request\('(GET|POST|PUT|PATCH|DELETE)',\s*(`[^`]*`|'[^']*')/g,
	(match, method, literal) => {
		const quote = literal[0];
		const inner = literal.slice(1, -1);
		if (!inner.startsWith('/')) return match;
		const qIndex = inner.indexOf('?');
		const pathPart = qIndex === -1 ? inner : inner.slice(0, qIndex);
		const query = qIndex === -1 ? '' : inner.slice(qIndex);
		const segs = pathPart.split('/').filter(Boolean);
		const next = transformSegments(segs, method);
		if (next === null) return match;
		count++;
		return `request('${method}', ${quote}/api/v1/${next.join('/')}${query}${quote}`;
	},
);

await writeFile(file, src);
console.log(`rewrote ${count} request paths in ${file}`);
