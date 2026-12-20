import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createRenderer } from '@bakablog/markdown/render';
import { describe, expect, it } from 'vitest';
import { dark, light } from './code-theme.ts';

type Theme = typeof light;

function channel(value: number) {
	const c = value / 255;
	return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
function luminance(hex: string) {
	const match = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex);
	if (!match) throw new Error(`不是六位色值：${hex}`);
	const [r, g, b] = match.slice(1).map((part) => channel(Number.parseInt(part, 16)));
	return 0.2126 * (r as number) + 0.7152 * (g as number) + 0.0722 * (b as number);
}
function contrast(a: string, b: string) {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
	return (hi + 0.05) / (lo + 0.05);
}

/** 主题里出现的全部前景色。 */
function foregrounds(theme: Theme) {
	const colors = new Set<string>([theme.fg as string]);
	for (const rule of theme.settings ?? []) {
		if (rule.settings.foreground) colors.add(rule.settings.foreground);
	}
	return colors;
}

async function codePaper() {
	const tokens = await readFile(join(import.meta.dirname, 'tokens.css'), 'utf8');
	const match = /--paper-code:\s*light-dark\((#[\da-f]{6}),\s*(#[\da-f]{6})\)/i.exec(tokens);
	if (!match) throw new Error('令牌里找不到 --paper-code');
	return { light: match[1] as string, dark: match[2] as string };
}

describe('代码配色', () => {
	it('底色就是令牌里的代码纸', async () => {
		const paper = await codePaper();
		expect(light.bg).toBe(paper.light);
		expect(dark.bg).toBe(paper.dark);
		expect(light.colors?.['editor.background']).toBe(paper.light);
		expect(dark.colors?.['editor.background']).toBe(paper.dark);
	});

	it.each([
		['日间', light],
		['夜间', dark],
	])('%s的每种颜色与代码纸的对比度不低于 4.5:1', (_, theme) => {
		const colors = foregrounds(theme);
		expect(colors.size).toBeGreaterThan(1);
		for (const color of colors) {
			expect(contrast(color, theme.bg as string), color).toBeGreaterThanOrEqual(4.5);
		}
	});

	it('只有注释用斜体，别处不要求粗体或斜体', () => {
		for (const theme of [light, dark])
			for (const rule of theme.settings ?? [])
				expect(rule.settings.fontStyle).toBe(
					[rule.scope].flat().includes('comment') ? 'italic' : undefined,
				);
	});

	it('日夜两套略有区别，但角色一一对应', () => {
		const day = [...foregrounds(light)];
		const night = [...foregrounds(dark)];
		expect(night).toHaveLength(day.length);
		for (const [i, color] of day.entries()) expect(night[i]).not.toBe(color);
	});

	it('渲染器按角色给代码上色', async () => {
		const renderer = createRenderer({ themes: { light, dark } });
		const { html } = await renderer.render(
			'```ts\n// 注释\nconst label = format("潮位", 42);\n```',
		);
		const color = (text: string) =>
			new RegExp(
				`style="--shiki-light:(#[\\da-f]{6});(?:--shiki-light-font-style:italic;)?--shiki-dark:(#[\\da-f]{6})(?:;--shiki-dark-font-style:italic)?">\\s*${text}<`,
				'i',
			)
				.exec(html)
				?.slice(1)
				.map((value) => value.toLowerCase());
		const role = (name: string) =>
			[light, dark].map(
				(theme) =>
					theme.settings?.find((rule) => [rule.scope].flat().includes(name))?.settings.foreground,
			);
		expect(color('const')).toEqual(role('storage.type'));
		expect(color('format')).toEqual(role('entity.name.function'));
		expect(color('42')).toEqual(role('constant.numeric'));
		expect(color('// 注释')).toEqual(role('comment'));
	});
});
