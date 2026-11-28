function extractTextFromTipTapNode(node: unknown): string {
	if (!node || typeof node !== 'object') {
		return '';
	}

	const n = node as Record<string, unknown>;
	// Skip codeBlock so reading time reflects prose
	if (n.type === 'codeBlock') {
		return '';
	}

	if (typeof n.text === 'string') {
		return n.text;
	}

	if (Array.isArray(n.content)) {
		return n.content.map(extractTextFromTipTapNode).filter(Boolean).join(' ');
	}

	return '';
}

export function calculateReadingTime(
	content: string | Record<string, unknown> | null | undefined,
	wordsPerMinute = 200,
): number {
	if (!content) {
		return 1;
	}

	let rawText = '';
	if (typeof content === 'string') {
		if (!content.trim()) {
			return 1;
		}
		rawText = content
			.replace(/```[\s\S]*?```/g, '')
			.replace(/<[^>]*>/g, '')
			.trim();
	} else if (typeof content === 'object') {
		rawText = extractTextFromTipTapNode(content).trim();
	}

	if (!rawText) {
		return 1;
	}

	const words = rawText.split(/\s+/).filter((word) => word.length > 0);
	const wordCount = words.length;

	return Math.max(1, Math.ceil(wordCount / wordsPerMinute));
}
