import { expect, it } from 'vitest';
import { withFontPreload } from './preload.ts';

const html = '<head><script data-early></script><link rel="stylesheet" href="/fonts/a.css"></head>';
const files = [
	{ id: 'page', weight: 300, url: '/light.woff2' },
	{ id: 'shared', weight: 300, url: '/shared.woff2' },
	{ id: 'page', weight: 400, url: '/regular.woff2' },
	{ id: 'kai', weight: 400, url: '/kai.woff2' },
	{ id: 'kai', weight: 500, url: '/medium.woff2' },
	{ id: 'mono', weight: 400, url: '/mono.woff2' },
	{ id: 'display', weight: 300, url: '/title-light.woff2' },
	{ id: 'display', weight: 400, url: '/title-regular.woff2' },
] as const;

it('按字重优先给首帧脚本共享片，没有共享片时用本页宋体', () => {
	const out = withFontPreload(html, files, true);
	expect(out).toContain(
		`data-early='{"serif300":"/shared.woff2","serif400":"/regular.woff2","kai400":"/kai.woff2","kai500":"/medium.woff2"}'`,
	);
	expect(out).toContain('<link rel="stylesheet" href="/fonts/a.css">');
});

it('纯界面页不把小字楷体当成正文预加载', () => {
	expect(withFontPreload(html, files, false)).not.toContain('kai');
});

it('找不到首帧脚本时报错，不静默跳过', () => {
	expect(() => withFontPreload('<head></head>', files, true)).toThrow('首帧脚本');
});
