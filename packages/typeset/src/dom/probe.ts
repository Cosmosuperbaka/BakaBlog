import { advanceOf } from '../font.ts';
import type { Layout } from './layout.ts';
import type { Fonts } from './read.ts';

export async function probe(
	fonts: Fonts,
	layout: Pick<Layout, 'style' | 'box'>,
	failures: string[] = [],
) {
	const host = document.createElement('div');
	host.style.cssText =
		'position:fixed;inset:0 auto auto 0;visibility:hidden;pointer-events:none;contain:strict;width:0;height:0';
	const full = new Set<string>();
	const checks: (() => void)[] = [];
	const loads: (() => Promise<void>)[] = [];
	try {
		for (const [family, table] of Object.entries(fonts)) {
			const font = `32px ${JSON.stringify(family)}`;
			const width = (text: string) =>
				[...text].reduce(
					(total, char) => total + (advanceOf(table, char.charCodeAt(0)) ?? 0) * 32,
					0,
				);
			const sample = (html: string, size = 'max-content') => {
				const block = document.createElement('div');
				block.className = 'bt-set';
				block.style.cssText = `font:${font};line-height:48px;width:${size};text-indent:0;letter-spacing:normal;word-spacing:normal`;
				block.innerHTML = html;
				host.append(block);
				return block;
			};
			const near = (block: Element, expected: number) =>
				Math.abs(layout.box(block).width - expected) <= 0.25;
			const test = (name: string, passed: boolean) => {
				if (!passed) failures.push(`${family}: ${name}`);
			};
			const strings = ['WiAM09', 'az.?!48', '《》，。', '天地中文']
				.map((text) => [...text].filter((char) => width(char)).join(''))
				.filter(Boolean);
			const letter = strings[0]?.charAt(0);
			if (!letter) {
				test('没有可校验的样字', false);
				return;
			}
			const quote = sample('<span class="bt-adjust bt-full">“</span>');
			loads.push(async () => {
				const faces = await document.fonts.load(font, strings.join('') + (width('“') ? '“' : ''));
				test('字体加载', faces.length > 0 && faces.every((face) => face.status === 'loaded'));
			});
			for (const text of strings) {
				const block = sample(text);
				checks.push(() => test(`字宽 ${text}`, near(block, width(text))));
			}
			const word = letter.repeat(4);
			const soft = sample(`${word}<wbr class="bt-cut">${word}`, `${width(word) + 1}px`);
			const hard = sample(`${word}<span class="bt-break"></span>${word}`);
			const left = sample(`${letter}<span class="bt-adjust bt-start">${letter}</span>${letter}`);
			const right = sample(`${letter}<span class="bt-adjust bt-end">${letter}</span>${letter}`);
			checks.push(() => {
				if (width('“') && near(quote, 32)) full.add(family);
				test(
					'nowrap / wbr',
					layout.style(soft).whiteSpace === 'nowrap' && layout.box(soft).height === 96,
				);
				test('强断', layout.box(hard).height === 96);
				test('收左半', near(left, 3 * width(letter) - 16));
				test('收右半', near(right, 3 * width(letter) - 16));
			});
		}
		document.body.append(host);
		await document.fonts.ready;
		await Promise.all(loads.map((load) => load()));
		await document.fonts.ready;
		for (const check of checks) check();
		if (loads.length && !failures.length) return full;
	} catch {
		failures.push('字体或测量不可用');
		return;
	} finally {
		host.remove();
	}
}
