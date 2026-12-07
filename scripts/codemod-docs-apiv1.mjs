#!/usr/bin/env node
/**
 * Codemod: prefix `/api/v1` and remap admin routes to `/admin/*`
 * across markdown docs (docs-v2 + root guides).
 *
 * - Table rows `| METHOD | `/path` | ...` get method-aware admin remapping.
 * - Inline `` `/path` `` spans get the same treatment when unambiguous.
 * - `/health`, `/health/*`, `/metrics`, `/api-docs*`, `/socket.io` are NOT
 *   prefixed (they are excluded from the global prefix in main.ts).
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, isAbsolute } from 'node:path';

const ROOT = process.cwd();
const TARGETS = ['docs-v2', 'POSTMAN_GUIDE.md', 'README.md', 'COMMIT_CONVENTION.md'];

const ALWAYS_ADMIN = new Set([
	'audit',
	'queues',
	'user-roles',
	'permissions',
	'content-sources',
]);

const API_SEGMENTS = new Set([
	'auth',
	'users',
	'posts',
	'comments',
	'categories',
	'tags',
	'topics',
	'collections',
	'flash-cards',
	'flash-cards-state',
	'checkin',
	'media',
	'queues',
	'audit',
	'permissions',
	'user-roles',
	'settings',
	'notifications',
	'dashboard',
	'series',
	'chat',
	'content-sources',
	'authors',
	'admin',
]);

const NO_PREFIX = new Set(['health', 'metrics', 'api-docs', 'api-docs-json', 'socket.io']);

// Generated files — regenerate instead of editing.
const SKIP_FILES = new Set(['endpoint-index.md']);

function seg0(path) {
	return path.split('/').filter(Boolean)[0] || '';
}

/** Remap a route to its `/admin/*` location. `method` may be null for inline mentions. */
function adminPath(method, path) {
	if (path.startsWith('/admin/') || path === '/admin') return path;
	const seg = seg0(path);
	const m = (method || '').toUpperCase();

	if (ALWAYS_ADMIN.has(seg)) return `/admin${path}`;

	if (seg === 'users') {
		if (path === '/users' && (m === 'GET' || m === 'POST')) return '/admin/users';
		if (path === '/users/student-cards') return '/admin/users/student-cards';
		if (/^\/users\/[^/]+\/(role|status)$/.test(path)) return `/admin${path}`;
		if (m === 'DELETE' && /^\/users\/[^/]+$/.test(path)) return `/admin${path}`;
		return path;
	}

	if (seg === 'posts') {
		if (/^\/posts\/[^/]+\/(publish|approve|reject|schedule|cancel-schedule)$/.test(path))
			return `/admin${path}`;
		if (path === '/posts/pending-count' || path.startsWith('/posts/admin'))
			return `/admin/posts${path.replace(/^\/posts\/?admin/, '') || ''}`;
		return path;
	}

	// Only bare resource paths move to /admin/* — sub-routes like
	// /categories/{id}/follow or /posts/{id}/reactions stay client-side.
	if (seg === 'categories' && m && m !== 'GET' && /^\/categories(\/[^/]+)?$/.test(path))
		return `/admin${path}`;
	if (
		seg === 'tags' &&
		(m === 'PATCH' || m === 'DELETE' || m === 'PUT') &&
		/^\/tags\/[^/]+$/.test(path)
	)
		return `/admin${path}`;
	if (seg === 'topics' && m && m !== 'GET' && /^\/topics(\/[^/]+)?$/.test(path))
		return `/admin${path}`;
	if (seg === 'comments' && /^\/comments\/[^/]+\/(hide|unhide)$/.test(path))
		return `/admin${path}`;
	if (seg === 'settings' && m === 'PUT') return `/admin${path}`;

	return path;
}

/** Prefix with /api/v1 unless the route is excluded from the global prefix. */
function prefixPath(path) {
	if (!path.startsWith('/')) return path;
	if (path.startsWith('/api/')) return path;
	if (path === '/') return '/api/v1';
	const seg = seg0(path);
	if (NO_PREFIX.has(seg)) return path;
	if (!API_SEGMENTS.has(seg)) return path;
	return `/api/v1${path}`;
}

function transformRoute(method, rawPath) {
	// Strip query strings / fragments for matching, keep them for output.
	const qIndex = rawPath.search(/[?#]/);
	const path = qIndex === -1 ? rawPath : rawPath.slice(0, qIndex);
	const suffix = qIndex === -1 ? '' : rawPath.slice(qIndex);
	// Normalize an existing /api/v1 prefix so admin remapping still applies
	// to routes that were prefixed by an earlier pass.
	let normalized = path;
	if (normalized === '/api/v1') normalized = '/';
	else if (normalized.startsWith('/api/v1/')) normalized = normalized.slice(7);
	const remapped = adminPath(method, normalized);
	return prefixPath(remapped) + suffix;
}

const METHOD_RE = /^(GET|POST|PATCH|PUT|DELETE|HEAD|OPTIONS)$/i;
let changedFiles = 0;
let changedLines = 0;

function processFile(file) {
	if (SKIP_FILES.has(file.split(/[\\/]/).pop())) return;
	const original = readFileSync(file, 'utf8');
	const lines = original.split('\n');
	let dirty = false;

	const out = lines.map((line) => {
		// Table row: | METHOD | `/path` | ...  or  | `/path` | METHOD | ...
		const tableMatch = line.match(
			/^(\|\s*)(GET|POST|PATCH|PUT|DELETE|HEAD|OPTIONS)(\s*\|\s*`)(\/[^`]*)`(.*)/i,
		);
		if (tableMatch) {
			const [, pre, method, mid, routePath, post] = tableMatch;
			const next = transformRoute(method, routePath);
			if (next !== routePath) {
				dirty = true;
				changedLines++;
				return `${pre}${method}${mid}${next}\`${post}`;
			}
			return line;
		}
		// Alternate table shape: | `/path` | METHOD | ...
		const tableMatch2 = line.match(
			/^(\|\s*`)(\/[^`]*)(`\s*\|\s*)(GET|POST|PATCH|PUT|DELETE|HEAD|OPTIONS)(\s*\|.*)/i,
		);
		if (tableMatch2) {
			const [, pre, routePath, mid, method, post] = tableMatch2;
			const next = transformRoute(method, routePath);
			if (next !== routePath) {
				dirty = true;
				changedLines++;
				return `${pre}${next}${mid}${method}${post}`;
			}
			return line;
		}
		// Heading: ### METHOD /path
		const headingMatch = line.match(
			/^(#{1,6}\s+)(GET|POST|PATCH|PUT|DELETE|HEAD|OPTIONS)(\s+)(\/\S*)(.*)/i,
		);
		if (headingMatch) {
			const [, hashes, method, space, routePath, post] = headingMatch;
			const next = transformRoute(method, routePath);
			if (next !== routePath) {
				dirty = true;
				changedLines++;
				return `${hashes}${method}${space}${next}${post}`;
			}
		}
		// Inline code spans `/path` (no method context): only unambiguous admin
		// prefixes + /api/v1 prefix.
		return line.replace(/`(\/[^`\s]+)`/g, (whole, routePath) => {
			if (routePath.includes(' ')) return whole;
			const next = transformRoute(null, routePath);
			if (next !== routePath) {
				dirty = true;
				changedLines++;
				return `\`${next}\``;
			}
			return whole;
		});
	});

	if (dirty) {
		writeFileSync(file, out.join('\n'));
		changedFiles++;
		console.log(`updated ${relative(ROOT, file)}`);
	}
}

function walk(target) {
	const abs = isAbsolute(target) ? target : join(ROOT, target);
	try {
		if (statSync(abs).isFile()) {
			if (abs.endsWith('.md')) processFile(abs);
			return;
		}
	} catch {
		return;
	}
	for (const entry of readdirSync(abs)) {
		const p = join(abs, entry);
		if (statSync(p).isDirectory()) walk(p);
		else if (entry.endsWith('.md')) processFile(p);
	}
}

for (const t of TARGETS) walk(t);
console.log(`Done: ${changedFiles} files, ${changedLines} route references updated.`);
