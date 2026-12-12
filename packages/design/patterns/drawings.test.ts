import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { leafArt, moon, readPalette, sealArt, stream } from './index.ts';

const tokens = readFileSync(join(import.meta.dirname, '../tokens.css'), 'utf8');
const day = readPalette(tokens, 'light');
const night = readPalette(tokens, 'dark');
const paint = (p: typeof day) => ({
	waterA: p['water-a'] as string,
	waterB: p['water-b'] as string,
	gilt: p.gilt as string,
});

const inline = {
	'流水 fall': stream({ kind: 'fall' }).svg,
	'流水 span': stream({ kind: 'span' }).svg,
	月相: moon().svg,
};
const solid = {
	'金箔 日': leafArt({ width: 1200, height: 630, palette: day, scheme: 'light' }).svg,
	'金箔 夜': leafArt({ width: 1200, height: 630, palette: night, scheme: 'dark', scale: 0.8 }).svg,
	'流水 写死色值': stream({ kind: 'span', paint: paint(day) }).svg,
	'流水 写死色值 夜': stream({ kind: 'fall', paint: paint(night) }).svg,
	'朱印 阴文': sealArt('square', day.cinnabar as string).svg,
	'朱印 阳文': sealArt('wide', night.cinnabar as string, 'yang').svg,
};

/** 画面上的颜色写法：十六进制、函数色、常见色名。蒙版里表示透明度的黑白不算。 */
const literal =
	/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab)\(|(?:fill|stroke|stop-color)="(?!none|url)[a-z]+"/i;

describe('内联图', () => {
	it('不写死色值，颜色全由 patterns.css 的类给', () => {
		for (const [name, svg] of Object.entries(inline)) {
			const outsideMask = svg.replace(/<mask[\s\S]*?<\/mask>/g, '');
			expect(outsideMask, name).not.toMatch(literal);
		}
	});

	it('没有 NaN，坐标最多一位小数', () => {
		for (const [name, svg] of Object.entries({ ...inline, ...solid })) {
			expect(svg, name).not.toMatch(/NaN|Infinity|undefined/);
			for (const [, d] of svg.matchAll(/ d="([^"]*)"/g)) expect(d, name).not.toMatch(/\.\d{2}/);
		}
	});

	it('体积：流水一段不超过 8 KB，月相图标不超过 1 KB', () => {
		expect(inline['流水 fall'].length).toBeLessThanOrEqual(8192);
		expect(inline['流水 span'].length).toBeLessThanOrEqual(8192);
		expect(inline.月相.length).toBeLessThanOrEqual(1024);
	});

	it('图里的 id 都以 ui- 开头，并且有引用的都能找到', () => {
		for (const [name, svg] of Object.entries({ ...inline, ...solid })) {
			const ids = [...svg.matchAll(/ id="([^"]*)"/g)].map((m) => m[1]);
			for (const id of ids) expect(id, name).toMatch(/^ui-[0-9a-z]+$/);
			for (const [, ref] of svg.matchAll(/(?:url\(#|href="#)([^)"]+)/g)) {
				expect(ids, name).toContain(ref);
			}
		}
	});

	it('装饰对读屏隐藏', () => {
		for (const [name, svg] of Object.entries(inline))
			expect(svg, name).toContain('aria-hidden="true"');
	});

	it('同样的种子永远给出同样的图，换种子换图', () => {
		expect(stream({ kind: 'fall' }).svg).toBe(inline['流水 fall']);
		expect(stream({ kind: 'fall', seed: '别的河' }).svg).not.toBe(inline['流水 fall']);
		expect(moon({ key: 'a' }).svg).not.toBe(moon({ key: 'b' }).svg);
		expect(leafArt({ width: 1200, height: 630, palette: day, scheme: 'light' }).svg).toBe(
			solid['金箔 日'],
		);
	});
});

describe('写死色值的图（分享图用）', () => {
	it('不依赖外部样式：没有 var(、light-dark(、color-mix(，也没有类', () => {
		for (const [name, svg] of Object.entries(solid)) {
			expect(svg, name).not.toMatch(/var\(|light-dark\(|color-mix\(|class=/);
		}
	});

	it('颜色取自 tokens.css，日夜各一组', () => {
		expect(solid['金箔 日']).toContain(day.leaf as string);
		expect(solid['金箔 夜']).toContain(night.leaf as string);
		expect(solid['朱印 阴文']).toContain(day.cinnabar as string);
		expect(day.leaf).not.toBe(night.leaf);
	});

	it('令牌里没有的颜色直接报错，不拿别的颜色顶替', () => {
		expect(() => leafArt({ width: 10, height: 10, palette: {}, scheme: 'light' })).toThrow(
			/--leaf/,
		);
	});
});
