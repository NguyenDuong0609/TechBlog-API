import { BadRequestException } from '@nestjs/common';
import { sanitizePlainText, sanitizeTipTapDoc } from './sanitize.util';

describe('sanitize.util', () => {
	describe('sanitizePlainText', () => {
		it('strips HTML tags, nested script tags, and javascript: protocols', () => {
			expect(
				sanitizePlainText(
					'<script>alert(1)</script>Hello <img src=x onerror=alert(1)><b>World</b>',
				),
			).toBe('alert(1)Hello World');
			const nested = sanitizePlainText(
				'<<script>script>alert(1)</</script>script>Safe',
			);
			expect(nested).toBe('script>alert(1)script>Safe');
			expect(nested).not.toContain('<');
			expect(sanitizePlainText('Click javascript:alert(1) here')).toBe(
				'Click alert(1) here',
			);
		});
	});

	describe('sanitizeTipTapDoc', () => {
		it('strips unknown nodes, unsafe links, svg data images, and event attributes', () => {
			const dirty = {
				type: 'doc',
				content: [
					{ type: 'script', content: [{ type: 'text', text: 'alert(1)' }] },
					{ type: 'iframe', attrs: { src: 'https://evil.test' } },
					{
						type: 'paragraph',
						attrs: { onclick: 'alert(1)' },
						content: [
							{
								type: 'text',
								text: 'Bad link',
								marks: [
									{ type: 'link', attrs: { href: 'javascript:alert(1)' } },
									{ type: 'bold' },
								],
							},
							{
								type: 'text',
								text: 'Good link',
								marks: [
									{
										type: 'link',
										attrs: { href: 'https://example.com', target: '_blank' },
									},
								],
							},
						],
					},
					{
						type: 'image',
						attrs: { src: 'data:image/svg+xml;base64,PHN2Zz4=' },
					},
					{
						type: 'image',
						attrs: {
							src: 'https://cdn.example.com/a.png',
							alt: '<b>Diagram</b>',
							onerror: 'alert(1)',
						},
					},
				],
			};

			const clean = sanitizeTipTapDoc(dirty);
			expect(clean.content).toHaveLength(2);
			expect(clean.content[0]).toEqual({
				type: 'paragraph',
				content: [
					{
						type: 'text',
						text: 'Bad link',
						marks: [{ type: 'bold' }],
					},
					{
						type: 'text',
						text: 'Good link',
						marks: [
							{
								type: 'link',
								attrs: { href: 'https://example.com', target: '_blank' },
							},
						],
					},
				],
			});
			expect(clean.content[1]).toEqual({
				type: 'image',
				attrs: {
					src: 'https://cdn.example.com/a.png',
					alt: 'Diagram',
				},
			});
		});

		it('rejects documents exceeding maxDepth or maxSizeBytes', () => {
			let nested: any = {
				type: 'paragraph',
				content: [{ type: 'text', text: 'x' }],
			};
			for (let i = 0; i < 30; i++) {
				nested = { type: 'blockquote', content: [nested] };
			}
			expect(() =>
				sanitizeTipTapDoc({ type: 'doc', content: [nested] }, { maxDepth: 10 }),
			).toThrow(BadRequestException);

			expect(() =>
				sanitizeTipTapDoc(
					{
						type: 'doc',
						content: [
							{
								type: 'paragraph',
								content: [{ type: 'text', text: 'a'.repeat(500) }],
							},
						],
					},
					{ maxSizeBytes: 100 },
				),
			).toThrow(BadRequestException);
		});
	});
});
