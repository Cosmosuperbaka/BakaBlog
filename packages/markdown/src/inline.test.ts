import { describe, expect, it } from 'vitest';
import { inlineLinks, inlineText, stripInlineVerbatim, stripTags } from './inline.ts';
import { lintPost } from './lint.ts';
import { measureText } from './stats.ts';

describe('行内扫描', () => {
	it('行内代码按同样长度的反引号配对', () => {
		expect(stripInlineVerbatim('甲`a,b`乙``c`d``丙')).toBe('甲 乙 丙');
		expect(stripInlineVerbatim('没有闭合的`反引号')).toBe('没有闭合的`反引号');
	});

	it('行内公式去掉，金额不算公式', () => {
		expect(stripInlineVerbatim('设 $a,b$ 与 $$x^2$$ 为')).toBe('设   与   为');
		expect(stripInlineVerbatim('一杯 $5，两杯 $9。')).toBe('一杯 $5，两杯 $9。');
	});

	it('链接与图片带上文字、地址与范围', () => {
		const text = '见[旧文](/posts/a/ "标题")和![海](/media/m1/sea.jpg)。';
		expect(inlineLinks(text)).toEqual([
			{ image: false, label: '旧文', target: '/posts/a/', start: 1, end: 21 },
			{ image: true, label: '海', target: '/media/m1/sea.jpg', start: 22, end: 45 },
		]);
		expect(inlineText(text, inlineLinks(text))).toBe('见旧文和 海 。');
	});

	it('裸网址去掉，紧跟着的中文留下', () => {
		const text = '详见https://a.com/x，或 www.a.com。后面';
		expect(inlineText(text, inlineLinks(text))).toBe('详见 ，或  。后面');
	});

	it('带链接的图片：图片与外层链接都认得', () => {
		expect(
			inlineLinks('[![海](/media/m1/sea.jpg)](/posts/sea/)').map((link) => [
				link.image,
				link.target,
			]),
		).toEqual([
			[true, '/media/m1/sea.jpg'],
			[false, '/posts/sea/'],
		]);
	});

	it('标签去掉，孤立的尖括号保留', () => {
		expect(stripTags('按<kbd>Ctrl</kbd>键，1 < 2')).toBe('按 Ctrl 键，1 < 2');
	});

	it('畸形的长行只扫一遍', () => {
		const size = 200_000;
		const bodies = [
			'['.repeat(size),
			'!['.repeat(size / 2),
			'[a]('.repeat(size / 4),
			'<'.repeat(size),
			'`'.repeat(size - 1),
			'` '.repeat(size / 2),
			'$a'.repeat(size / 2),
			'$$a'.repeat(size / 3),
		];
		const started = Date.now();
		for (const body of bodies) {
			measureText(body);
			lintPost(
				{ summary: '摘要', tags: ['标签'], body },
				{ mediaPaths: new Set(), postSlugs: new Set() },
			);
		}
		// 线性扫描在几十毫秒内完成；逐个起点重扫的写法在这个长度上要以分钟计。
		expect(Date.now() - started).toBeLessThan(3000);
	});
});
