import { expect, it } from 'vitest';
import { withFontPreload } from './preload.ts';

it('预加载插在字体样式表之前', () => {
	const html = '<head><meta charset="utf-8"><link rel="stylesheet" href="/fonts/a.css"></head>';
	expect(withFontPreload(html, '/fonts/a.css', '/fonts/shared.1a2b.woff2')).toBe(
		'<head><meta charset="utf-8"><link rel="preload" href="/fonts/shared.1a2b.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/fonts/a.css"></head>',
	);
});

it('找不到样式表时报错，不静默跳过', () => {
	expect(() => withFontPreload('<head></head>', '/fonts/a.css', '/x.woff2')).toThrow(
		'/fonts/a.css',
	);
});
