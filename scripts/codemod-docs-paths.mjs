// One-off codemod: rewrite `METHOD /path` occurrences in markdown docs
// to the new /api/v1 prefix and /api/v1/admin/* layout.
import { readFile, writeFile } from 'node:fs/promises';
import { glob } from 'node:fs/promises';
import { execSync } from 'node:child_process';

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
	if (SKIP.has(s[0])) return null;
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

const files = [
	...execSync('fd -e md . docs-v2', { encoding: 'utf8' })
		.split('\n')
		.filter(Boolean),
	'POSTMAN_GUIDE.md',
	'README.md',
];

// Matches `METHOD /some/path` (method word + path starting with /)
const pattern =
	/\b(GET|POST|PUT|PATCH|DELETE)(\s+)(\/[^\s`"'|<>()\[\]*]+)/g;

let total = 0;
for (const file of files) {
	let src;
	try {
		src = await readFile(file, 'utf8');
	} catch {
		continue;
	}
	let count = 0;
	const out = src.replace(pattern, (match, method, space, rawPath) => {
		// trim trailing punctuation that isn't part of the path
		const trimmed = rawPath.replace(/[.,;:!]+$/, '');
		const trailing = rawPath.slice(trimmed.length);
		const qIndex = trimmed.indexOf('?');
		const pathPart = qIndex === -1 ? trimmed : trimmed.slice(0, qIndex);
		const query = qIndex === -1 ? '' : trimmed.slice(qIndex);
		const segs = pathPart.split('/').filter(Boolean);
		if (segs[0] === 'api') return match; // already migrated
		const next = transformSegments(segs, method);
		if (next === null) return match;
		count++;
		return `${method}${space}/api/v1/${next.join('/')}${query}${trailing}`;
	});
	if (count) {
		await writeFile(file, out);
		total += count;
		console.log(`${file}: ${count} paths`);
	}
}
console.log(`total: ${total}`);
