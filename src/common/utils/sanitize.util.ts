import { BadRequestException } from '@nestjs/common';

const DEFAULT_MAX_DEPTH = 25;
const DEFAULT_MAX_SIZE_BYTES = 500_000;

const ALLOWED_NODE_TYPES = new Set([
	'doc',
	'paragraph',
	'text',
	'heading',
	'bulletList',
	'orderedList',
	'listItem',
	'blockquote',
	'codeBlock',
	'hardBreak',
	'horizontalRule',
	'image',
	'table',
	'tableRow',
	'tableHeader',
	'tableCell',
]);

const ALLOWED_MARK_TYPES = new Set([
	'bold',
	'italic',
	'strike',
	'code',
	'underline',
	'link',
	'highlight',
	'textStyle',
]);

function isSafeLinkHref(raw: unknown): raw is string {
	if (typeof raw !== 'string') return false;
	const trimmed = raw.trim();
	if (!trimmed) return false;
	const normalized = trimmed.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
	if (
		normalized.startsWith('javascript:') ||
		normalized.startsWith('vbscript:') ||
		normalized.startsWith('data:')
	) {
		return false;
	}
	return (
		normalized.startsWith('http://') ||
		normalized.startsWith('https://') ||
		normalized.startsWith('mailto:') ||
		normalized.startsWith('/') ||
		normalized.startsWith('#')
	);
}

function isSafeImageSrc(raw: unknown): raw is string {
	if (typeof raw !== 'string') return false;
	const trimmed = raw.trim();
	if (!trimmed) return false;
	const normalized = trimmed.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
	if (normalized.startsWith('data:image/svg+xml')) {
		return false;
	}
	if (
		/^data:image\/(png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=]+$/i.test(
			normalized,
		)
	) {
		return true;
	}
	return (
		normalized.startsWith('http://') ||
		normalized.startsWith('https://') ||
		normalized.startsWith('/')
	);
}

export function sanitizePlainText(input: string): string {
	if (typeof input !== 'string') return '';
	let out = input;
	let prev: string;
	do {
		prev = out;
		out = out.replace(/<[^>]*>/g, '');
	} while (out !== prev);

	out = out.replace(/(javascript|vbscript)\s*:/gi, '');
	return out.trim();
}

function sanitizeMarks(marks: unknown): Array<Record<string, any>> | undefined {
	if (!Array.isArray(marks)) return undefined;
	const clean: Array<Record<string, any>> = [];
	for (const mark of marks) {
		if (!mark || typeof mark !== 'object' || Array.isArray(mark)) continue;
		const type = (mark as Record<string, any>).type;
		if (typeof type !== 'string' || !ALLOWED_MARK_TYPES.has(type)) continue;

		if (type === 'link') {
			const attrs = (mark as Record<string, any>).attrs || {};
			if (!isSafeLinkHref(attrs.href)) {
				continue;
			}
			const safeAttrs: Record<string, any> = { href: attrs.href.trim() };
			if (attrs.target === '_blank' || attrs.target === '_self') {
				safeAttrs.target = attrs.target;
			}
			if (typeof attrs.rel === 'string') {
				safeAttrs.rel = sanitizePlainText(attrs.rel);
			}
			clean.push({ type, attrs: safeAttrs });
		} else if (type === 'textStyle' || type === 'highlight') {
			const attrs = (mark as Record<string, any>).attrs || {};
			const safeAttrs: Record<string, any> = {};
			if (
				typeof attrs.color === 'string' &&
				/^#[0-9a-fA-F]{3,8}$/.test(attrs.color.trim())
			) {
				safeAttrs.color = attrs.color.trim();
			}
			clean.push(
				Object.keys(safeAttrs).length ? { type, attrs: safeAttrs } : { type },
			);
		} else {
			clean.push({ type });
		}
	}
	return clean.length ? clean : undefined;
}

function sanitizeNodeAttrs(
	type: string,
	rawAttrs: unknown,
): Record<string, any> | undefined {
	if (!rawAttrs || typeof rawAttrs !== 'object' || Array.isArray(rawAttrs)) {
		return undefined;
	}
	const attrs = rawAttrs as Record<string, any>;
	switch (type) {
		case 'heading': {
			const level = Number(attrs.level);
			return {
				level: Number.isInteger(level) && level >= 1 && level <= 6 ? level : 2,
			};
		}
		case 'codeBlock': {
			if (
				typeof attrs.language === 'string' &&
				/^[a-zA-Z0-9_-]{1,32}$/.test(attrs.language)
			) {
				return { language: attrs.language };
			}
			return undefined;
		}
		case 'image': {
			if (!isSafeImageSrc(attrs.src)) {
				return null as any; // signal to drop unsafe image node
			}
			const safe: Record<string, any> = { src: attrs.src.trim() };
			if (typeof attrs.alt === 'string')
				safe.alt = sanitizePlainText(attrs.alt);
			if (typeof attrs.title === 'string')
				safe.title = sanitizePlainText(attrs.title);
			return safe;
		}
		case 'orderedList': {
			const start = Number(attrs.start);
			return Number.isInteger(start) && start >= 1 ? { start } : undefined;
		}
		case 'tableCell':
		case 'tableHeader': {
			const safe: Record<string, any> = {};
			if (Number.isInteger(attrs.colspan) && attrs.colspan > 0)
				safe.colspan = attrs.colspan;
			if (Number.isInteger(attrs.rowspan) && attrs.rowspan > 0)
				safe.rowspan = attrs.rowspan;
			return Object.keys(safe).length ? safe : undefined;
		}
		default:
			return undefined;
	}
}

function sanitizeNode(
	node: unknown,
	depth: number,
	maxDepth: number,
): Record<string, any> | null {
	if (depth > maxDepth) {
		throw new BadRequestException(
			`Post content exceeds maximum nesting depth of ${maxDepth}`,
		);
	}
	if (!node || typeof node !== 'object' || Array.isArray(node)) {
		return null;
	}

	const raw = node as Record<string, any>;
	if (typeof raw.type !== 'string' || !ALLOWED_NODE_TYPES.has(raw.type)) {
		return null;
	}

	if (raw.type === 'text') {
		if (typeof raw.text !== 'string') return null;
		const result: Record<string, any> = { type: 'text', text: raw.text };
		const marks = sanitizeMarks(raw.marks);
		if (marks) result.marks = marks;
		return result;
	}

	const safeAttrs = sanitizeNodeAttrs(raw.type, raw.attrs);
	if (safeAttrs === null) {
		return null;
	}

	const sanitized: Record<string, any> = { type: raw.type };
	if (safeAttrs && Object.keys(safeAttrs).length) {
		sanitized.attrs = safeAttrs;
	}

	if (Array.isArray(raw.content)) {
		const children: Array<Record<string, any>> = [];
		for (const child of raw.content) {
			const cleanChild = sanitizeNode(child, depth + 1, maxDepth);
			if (cleanChild) {
				children.push(cleanChild);
			}
		}
		sanitized.content = children;
	}

	return sanitized;
}

export function sanitizeTipTapDoc(
	doc: Record<string, any>,
	options?: { maxDepth?: number; maxSizeBytes?: number },
): Record<string, any> {
	if (
		!doc ||
		typeof doc !== 'object' ||
		Array.isArray(doc) ||
		doc.type !== 'doc'
	) {
		throw new BadRequestException('Invalid TipTap document');
	}

	const maxDepth = options?.maxDepth ?? DEFAULT_MAX_DEPTH;
	const maxSizeBytes = options?.maxSizeBytes ?? DEFAULT_MAX_SIZE_BYTES;
	const serializedSize = Buffer.byteLength(JSON.stringify(doc), 'utf8');
	if (serializedSize > maxSizeBytes) {
		throw new BadRequestException(
			`Post content exceeds maximum allowed size of ${maxSizeBytes} bytes`,
		);
	}

	return sanitizeNode(doc, 0, maxDepth) ?? { type: 'doc', content: [] };
}
