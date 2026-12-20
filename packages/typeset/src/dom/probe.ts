import { advanceOf } from '../font.ts';
import { hasSegmenter } from '../grapheme.ts';
import { probeDash, probeGroups, probeHan } from '../probe-text.ts';
import type { Layout } from './layout.ts';
import type { Fonts } from './read.ts';
import { cutSpacing, pairedGlyph } from './write.ts';

export async function probe(
	fonts: Fonts,
	layout: Pick<Layout, 'style' | 'box'>,
	weights: Readonly<Record<string, number>> = {},
) {
	const failures: string[] = [];
	const full = new Set<string>();
	const paired = new Set<string>();
	const result = {
		supported: false,
		softBreak: false,
		forcedBreak: false,
		justify: false,
		manual: false,
		spaceCut: false,
		full,
		paired,
		failures,
	};
	if (!hasSegmenter()) {
		failures.push('缺少 Intl.Segmenter');
		return result;
	}
	const host = document.createElement('div');
	host.style.cssText =
		'position:fixed;inset:0 auto auto 0;visibility:hidden;pointer-events:none;contain:strict;width:0;height:0';
	let softCount = 0,
		forcedCount = 0,
		chinese = 0,
		justified = 0,
		manual = 0,
		missed = 0,
		safe = 0;
	const checks: (() => void)[] = [];
	const loads: (() => Promise<void>)[] = [];
	try {
		for (const [family, table] of Object.entries(fonts)) {
			const weight = weights[family] ?? 400;
			const name = JSON.stringify(family);
			const font = `${weight} 32px ${name}`;
			const width = (text: string) =>
				[...text].reduce(
					(total, char) => total + (advanceOf(table, char.charCodeAt(0)) ?? 0) * 32,
					0,
				);
			const sample = (html: string, size = 'max-content') => {
				const block = document.createElement('div');
				block.className = 'bt-set';
				// font 简写会把 font-kerning 重置成 auto，盖掉样式表关掉的字偶，所以逐项写。
				block.style.cssText = `font-family:${name};font-size:32px;font-style:normal;font-weight:${weight};line-height:48px;width:${size};text-indent:0;letter-spacing:normal;word-spacing:normal`;
				block.innerHTML = html;
				host.append(block);
				return block;
			};
			const near = (block: Element, expected: number) =>
				Math.abs(layout.box(block).width - expected) <= 0.25;
			const test = (name: string, passed: boolean) => {
				if (!passed) failures.push(`${family}: ${name}`);
			};
			const strings = probeGroups
				.map((text) => [...text].filter((char) => width(char)).join(''))
				.filter(Boolean);
			const letter = strings[0]?.charAt(0);
			if (!letter) {
				test('没有可校验的样字', false);
				return result;
			}
			const dash = sample(`<span class="bt-adjust bt-full">${probeDash}</span>`);
			// 只量生成的字形，不能让原字的补距掩盖 fwid 失效。
			const pair = sample(
				`<span class="bt-adjust bt-full" data-bt-glyph="${pairedGlyph(probeDash)}"></span>`,
			);
			loads.push(async () => {
				const text = strings.join('') + (width(probeDash) ? probeDash : '');
				const faces = await document.fonts.load(font, text);
				test('字体加载', faces.length > 0 && faces.every((face) => face.status === 'loaded'));
			});
			for (const text of strings) {
				const block = sample(text);
				checks.push(() => test(`字宽 ${text}`, near(block, width(text))));
			}
			const word = letter.repeat(4);
			const cut = '<span class="bt-cut"></span>';
			const soft = sample(`${word}${cut}${word}`, `${width(word) + 1}px`);
			const hard = sample(`${word}<span class="bt-break"></span>${word}`);
			// 等宽西文字族未必含汉字。只用表内汉字量第一行实际伸展后的宽度。
			const han = [...probeHan].find((ch) => width(ch))?.repeat(4);
			if (han) {
				chinese++;
				const expected = width(han) + 16;
				const block = sample(`<span>${han}</span>${cut}${han}`, `${expected}px`);
				const expanded = sample(
					`<span><span class="bt-adjust" style="--bt-stretch:${16 / 3}px">${han.slice(0, -1)}</span>${han.charAt(0)}</span>${cut}${han}`,
					`${expected}px`,
				);
				expanded.classList.add('bt-manual');
				// 余量能放下一个字，放不下紧随的行内元素。另测断点后直接接独立行内盒。
				const char = han.charAt(0);
				const slack = width(char) * 1.25;
				const size = `${width(han) + slack}px`;
				const trials = [
					`${char}<span>${char}</span>`,
					`<span style="display:inline-block">${han}</span>`,
				].map((tail) => {
					const text = `${han}${cut}${tail}`;
					const plain = sample(text, size);
					const spaced = sample(text, size);
					const marker = spaced.querySelector<HTMLElement>('.bt-cut');
					if (marker) marker.style.wordSpacing = cutSpacing(slack);
					return { plain, spaced };
				});
				checks.push(() => {
					const first = block.firstElementChild;
					if (first && layout.box(block).height === 96 && near(first, expected)) justified++;
					const spaced = expanded.firstElementChild;
					if (spaced && layout.box(expanded).height === 96 && near(spaced, expected)) manual++;
					if (trials.some(({ plain }) => layout.box(plain).height === 48)) missed++;
					if (
						trials.every(
							({ spaced }) =>
								layout.box(spaced).height === 96 && spaced.scrollWidth <= spaced.clientWidth,
						)
					)
						safe++;
				});
			}
			const left = sample(`${letter}<span class="bt-adjust bt-start">${letter}</span>${letter}`);
			const right = sample(`${letter}<span class="bt-adjust bt-end">${letter}</span>${letter}`);
			checks.push(() => {
				if (width(probeDash)) {
					if (near(dash, 32)) full.add(family);
					else if (near(pair, 32)) {
						full.add(family);
						paired.add(family);
					}
				}
				if (layout.style(soft).whiteSpace === 'nowrap' && layout.box(soft).height === 96)
					softCount++;
				else test('软断', false);
				if (layout.box(hard).height === 96) forcedCount++;
				else test('强断', false);
				test('收左半', near(left, 3 * width(letter) - 16));
				test('收右半', near(right, 3 * width(letter) - 16));
			});
		}
		document.body.append(host);
		// 冷启动时过早请求样字可能导致加载检查失败，先等页面字体就绪。
		await document.fonts.ready;
		await Promise.all(loads.map((load) => load()));
		await document.fonts.ready;
		for (const check of checks) check();
		result.softBreak = loads.length > 0 && softCount === loads.length;
		result.forcedBreak = loads.length > 0 && forcedCount === loads.length;
		result.justify = chinese > 0 && justified === chinese;
		result.manual = !result.justify && chinese > 0 && manual === chinese;
		result.spaceCut = missed > 0 && safe === chinese;
		result.supported = result.softBreak && result.forcedBreak && !failures.length;
	} catch {
		failures.push('字体或测量不可用');
	} finally {
		host.remove();
	}
	return result;
}
