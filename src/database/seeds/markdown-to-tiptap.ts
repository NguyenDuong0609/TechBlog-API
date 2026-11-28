export interface TipTapMark {
	type: string;
	attrs?: Record<string, unknown>;
}

export interface TipTapNode {
	type: string;
	attrs?: Record<string, unknown>;
	content?: TipTapNode[];
	marks?: TipTapMark[];
	text?: string;
}

export interface TipTapDoc {
	type: 'doc';
	content: TipTapNode[];
}

function parseInline(text: string): TipTapNode[] {
	const nodes: TipTapNode[] = [];
	const tokenRegex = /`[^`\n]+`|\*\*[^*\n]+\*\*/g;
	let lastIndex = 0;
	let match: RegExpExecArray | null;

	while ((match = tokenRegex.exec(text)) !== null) {
		if (match.index > lastIndex) {
			nodes.push({ type: 'text', text: text.slice(lastIndex, match.index) });
		}
		const token = match[0];
		if (token.startsWith('`')) {
			nodes.push({
				type: 'text',
				text: token.slice(1, -1),
				marks: [{ type: 'code' }],
			});
		} else {
			const inner = token.slice(2, -2);
			// Recurse so bold can wrap inline code (e.g. **`cmd`**)
			const innerNodes = parseInline(inner);
			for (const node of innerNodes) {
				nodes.push({
					...node,
					marks: [...(node.marks || []), { type: 'bold' }],
				});
			}
		}
		lastIndex = match.index + token.length;
	}

	if (lastIndex < text.length) {
		nodes.push({ type: 'text', text: text.slice(lastIndex) });
	}

	return nodes.length > 0 ? nodes : [{ type: 'text', text: '' }];
}

function paragraph(text: string): TipTapNode {
	return { type: 'paragraph', content: parseInline(text) };
}

/**
 * Converts the markdown-ish blog content used by the sample datasets
 * (headings, fenced code blocks, bullet/ordered lists, bold, inline code,
 * horizontal rules) into a TipTap JSON document.
 */
export function markdownToTipTap(markdown: string): TipTapDoc {
	const lines = markdown.split(/\r?\n/);
	const content: TipTapNode[] = [];

	let i = 0;
	while (i < lines.length) {
		const line = lines[i];

		// Fenced code block
		const fence = line.match(/^```(\w*)\s*$/);
		if (fence) {
			const lang = fence[1] || null;
			const codeLines: string[] = [];
			i++;
			while (i < lines.length && !/^```\s*$/.test(lines[i])) {
				codeLines.push(lines[i]);
				i++;
			}
			i++; // skip closing fence
			content.push({
				type: 'codeBlock',
				attrs: { language: lang },
				content: [{ type: 'text', text: codeLines.join('\n') }],
			});
			continue;
		}

		// Headings
		const heading = line.match(/^(#{1,3})\s+(.*)$/);
		if (heading) {
			content.push({
				type: 'heading',
				attrs: { level: heading[1].length },
				content: parseInline(heading[2].trim()),
			});
			i++;
			continue;
		}

		// Horizontal rule
		if (/^\s*---+\s*$/.test(line)) {
			content.push({ type: 'horizontalRule' });
			i++;
			continue;
		}

		// Unordered list
		if (/^\s*-\s+/.test(line)) {
			const items: TipTapNode[] = [];
			while (i < lines.length && /^\s*-\s+/.test(lines[i])) {
				items.push({
					type: 'listItem',
					content: [paragraph(lines[i].replace(/^\s*-\s+/, '').trim())],
				});
				i++;
			}
			content.push({ type: 'bulletList', content: items });
			continue;
		}

		// Ordered list
		const ordered = line.match(/^\s*(\d+)\.\s+/);
		if (ordered) {
			const start = parseInt(ordered[1], 10);
			const items: TipTapNode[] = [];
			while (i < lines.length) {
				const m = lines[i].match(/^\s*\d+\.\s+/);
				if (!m) break;
				items.push({
					type: 'listItem',
					content: [paragraph(lines[i].replace(/^\s*\d+\.\s+/, '').trim())],
				});
				i++;
			}
			content.push({
				type: 'orderedList',
				attrs: start > 1 ? { start } : undefined,
				content: items,
			});
			continue;
		}

		// Blank line
		if (line.trim() === '') {
			i++;
			continue;
		}

		// Paragraph: accumulate consecutive non-empty lines
		const paraLines: string[] = [];
		while (
			i < lines.length &&
			lines[i].trim() !== '' &&
			!/^```/.test(lines[i]) &&
			!/^#{1,3}\s/.test(lines[i]) &&
			!/^\s*-\s+/.test(lines[i]) &&
			!/^\s*\d+\.\s+/.test(lines[i]) &&
			!/^\s*---+\s*$/.test(lines[i])
		) {
			paraLines.push(lines[i].trim());
			i++;
		}
		content.push(paragraph(paraLines.join(' ')));
	}

	return { type: 'doc', content };
}
