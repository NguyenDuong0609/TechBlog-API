#!/usr/bin/env node
/**
 * Generate docs-v2/04-API/endpoint-index.md — a complete endpoint index
 * grouped by OpenAPI tag, from openapi.json (repo root) or a live spec URL.
 *
 * Usage:
 *   node scripts/generate-api-index.mjs [openapi.json path | http(s) URL]
 *   OPENAPI_URL=http://localhost:3000/api-docs-json node scripts/generate-api-index.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';

const SOURCE =
	process.argv[2] || process.env.OPENAPI_URL || 'openapi.json';
const OUT = 'docs-v2/04-API/endpoint-index.md';

const doc = SOURCE.startsWith('http')
	? await (await fetch(SOURCE)).json()
	: JSON.parse(readFileSync(SOURCE, 'utf8'));

const GROUP_ORDER = [
	'auth',
	'users',
	'Admin Users',
	'follows',
	'user-roles',
	'permissions',
	'topics',
	'Admin Topics',
	'categories',
	'Admin Categories',
	'tags',
	'Admin Tags',
	'posts',
	'Admin Posts',
	'reactions',
	'series',
	'authors',
	'comments',
	'Admin Comments',
	'notifications',
	'settings',
	'Admin Settings',
	'media',
	'chat',
	'dashboard',
	'Flash Cards State',
	'content sources',
	'admin manifest',
	'Queue Monitoring',
	'Audit',
	'Health',
	'Metrics',
	'App',
];

const groups = new Map();
for (const [routePath, pathItem] of Object.entries(doc.paths || {})) {
	for (const [method, op] of Object.entries(pathItem)) {
		if (!['get', 'post', 'put', 'patch', 'delete'].includes(method)) continue;
		const tag = (op.tags && op.tags[0]) || 'Other';
		if (!groups.has(tag)) groups.set(tag, []);
		groups.get(tag).push({ method: method.toUpperCase(), path: routePath, op });
	}
}

const esc = (s) => String(s || '').replace(/\|/g, '\\|');

let md = `# Endpoint Index

> File này được generate từ OpenAPI spec — **không sửa tay**.
> Regenerate: \`OPENAPI_URL=http://localhost:3000/api-docs-json node scripts/generate-api-index.mjs\`
> hoặc sau khi export spec: \`node scripts/generate-api-index.mjs openapi.json\`.

Base URL: \`/api/v1\` (trừ \`/health*\`, \`/metrics\` không có prefix).
Swagger UI: \`/api\` (Basic auth) · OpenAPI JSON: \`/api-docs-json\`.

`;

const orderedTags = [
	...GROUP_ORDER.filter((t) => groups.has(t)),
	...[...groups.keys()].filter((t) => !GROUP_ORDER.includes(t)),
];

let total = 0;
for (const tag of orderedTags) {
	const routes = groups.get(tag).sort(
		(a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method),
	);
	total += routes.length;
	md += `## ${tag} (${routes.length})\n\n`;
	md += '| Method | Endpoint | Summary |\n|--------|----------|---------|\n';
	for (const r of routes) {
		md += `| ${r.method} | \`${r.path}\` | ${esc(r.op.summary)} |\n`;
	}
	md += '\n';
}

md += `---\n\n*Tổng cộng ${total} operations · ${orderedTags.length} nhóm.*\n`;

writeFileSync(OUT, md);
console.log(`Wrote ${OUT} — ${total} operations, ${orderedTags.length} groups.`);
