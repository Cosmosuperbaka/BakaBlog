/** biome-ignore-all lint/style/noNonNullAssertion: 列下标由同一次切分或已检查的区间给出。 */
import { describe, expect, it, vi } from 'vitest';
import { auditWord, longWords } from '../fixtures/long-words.ts';
import {
	explain,
	type Fragment,
	type PrepareOptions,
	planParagraph,
	prepareParagraph,
	type TextFragment,
	typeset,
} from './index.ts';
import { Geometry, materialize } from './line.ts';
import { K, readParagraph } from './prepare.ts';

const font = {
	id: '正文',
	tables: [],
	measure: (s: string, size: number) =>
		[...s].reduce(
			(w, ch) => w + (/[\x21-\x7e“”‘’·]/u.test(ch) ? 0.5 : ch === ' ' ? 0.4 : 1) * size,
			0,
		),
};
const text = (s: string, extra: Partial<TextFragment> = {}): TextFragment => ({
	kind: 'text',
	text: s,
	font,
	size: 16,
	fullWidth: true,
	...extra,
});
function section(s: string, extra: Partial<TextFragment> = {}) {
	return readParagraph([text(s, extra)], {}).sections[0]!;
}
function line(f: Fragment[], width = 1000, options: PrepareOptions = {}) {
	const p = readParagraph(f, options),
		a = p.sections[0]!;
	return materialize(new Geometry(a, p), 0, a.text.length, width, -1, 0);
}
const ps = (s: string) =>
	line([text(s)])
		.adjustments.filter((a) => a.kind === 'punctuation')
		.map((a) => [a.start.offset, a.side, a.delta]);
const full = (s: string) =>
	line([text(s)])
		.adjustments.filter((a) => a.kind === 'full-width')
		.map((a) => a.start.offset);
const mixed = (f: Fragment[]) => line(f).adjustments.filter((a) => a.reason === 'mixed');
const edge = (side: 'start' | 'end', barrier: boolean, width = 0): Fragment => ({
	kind: 'edge',
	side,
	width,
	barrier,
});

describe('分类与每个硬禁则', () => {
	for (const [chars, kind] of [
		['（〔［｛〈《「『【〖', K.open],
		['）〕］｝〉》」』】〗', K.close],
		['、，：；', K.pause],
		['。．！？', K.stop],
		['・‧', K.dot],
		['…', K.pair],
		['–～／', K.connector],
		['漢あカ한Ａ１', K.han],
		['　＊', K.symbol],
	] as const)
		for (const ch of chars) it(`分类 ${ch}`, () => expect(section(ch).kind).toEqual([kind]));
	for (const ch of '）〕］｝〉》」』】〗、，：；。．！？・‧–～／,.;:!?)]}%')
		it(`避头 ${ch}`, () => expect(section(`甲${ch}乙`).rule[1]).toBe('避头'));
	for (const ch of '（〔［｛〈《「『【〖([{$¥')
		it(`避尾 ${ch}`, () => expect(section(`甲${ch}乙`).rule[2]).toBe('避尾'));
	it('全宽引号与点应用相同禁则', () => {
		for (const [l, r] of [
			['“', '”'],
			['‘', '’'],
		])
			expect(section(`${l}甲${r}·乙`).rule.slice(1, 4)).toEqual(['避尾', '避头', '避头']);
		for (const ch of ['·', '・', '‧']) expect(section(`甲${ch}乙`).kind[1]).toBe(K.dot);
	});
	it.each(['—', '…'])('每两个 %s 一体，对与对间可断并加罚分', (ch) => {
		expect(section(`甲${ch.repeat(4)}乙`).rule.slice(1, 5)).toEqual([
			'破折省略避头',
			'成对标点',
			'破折省略避头',
			'成对标点',
		]);
		expect(line([text(ch.repeat(2))]).slots).toBe(0);
	});
	it('数字串、后缀、符号一起保留', () => {
		for (const ch of '%％‰°℃℉') expect(section(`3${ch}`).rule[1]).toBe('数字组合');
		for (const ch of '+-＋－−±$¥￥€£') expect(section(`${ch}3`).rule[1]).toBe('数字组合');
		expect(section('123').rule.slice(1, 3)).toEqual(['数字组合', '数字组合']);
		for (const s of [
			'123456',
			'−123‰',
			'$123%',
			'12℃',
			'12℉',
			'±12°',
			'12.34',
			'1.2.3',
			'192.168.0.1',
			'1,234',
			'＋１２．３４％',
			'－１，２３４',
			'￥５，６７８．９',
		]) {
			const l = typeset([text(s)], { widths: 4 }).lines;
			expect(l).toHaveLength(1);
			expect(l[0]!.overflow).toBeGreaterThan(0);
		}
		expect(section('2026 年').rule[4]).toBe('数字接汉字');
		expect(
			typeset([text('１'), edge('end', true, 2), text('２')], { widths: 18 }).lines.map(
				(l) => l.used,
			),
		).toEqual([18, 16]);
	});
	it('不换行空格与两种黏字符的两侧都不断', () => {
		expect(section('甲\u00a0乙').rule.slice(1, 3)).toEqual(['不换行空格', '不换行空格']);
		for (const ch of ['\u2060', '\ufeff']) expect(section(`甲${ch}乙`).rule[1]).toBe('黏字符');
		expect(line([text('甲\u00a0乙')]).natural).toBe(48);
	});
	it('软连字符透明，零宽空格提供词内断点', () => {
		expect(section('ab\u00adcd').rule[2]).toBe('紧急拆词');
		expect(section('ab\u200bcd').rule[2]).toBe('');
		expect(line([text('ab\u00adcd')]).natural).toBe(32);
		expect(section('e\u00ad\u0301').text).toEqual(['e\u0301']);
	});
	it('附前原子即使超宽也与标记文字同一行，单独大盒独行', () => {
		const atom: Fragment = { kind: 'atom', width: 100 };
		const f = [text('甲乙'), atom, text('丙')];
		expect(typeset(f, { widths: 32 }).lines.map((l) => l.used)).toEqual([32, 100, 16]);
		expect(
			typeset([text('甲乙'), { ...atom, attachPrevious: true }], { widths: 32 }).lines.map(
				(l) => l.used,
			),
		).toEqual([16, 116]);
	});
});
describe('字素、字体与语境', () => {
	it('逐码位按栈回退，缺字整词按字体标识及字号缓存', () => {
		const measure = vi.fn(() => 31);
		const f = {
			id: '栈',
			measure,
			tables: [
				{ unitsPerEm: 10, advances: [[65, 1, 5]] as const },
				{ unitsPerEm: 10, advances: [[65, 2, 9]] as const },
			],
		};
		const cache = new Map();
		expect(line([text('AB', { font: f, size: 10 })]).natural).toBe(14);
		for (let i = 0; i < 2; i++)
			expect(line([text('ABC', { font: f })], 100, { measureCache: cache }).natural).toBe(31);
		expect(measure.mock.calls).toEqual([['ABC', 16]]);
		line([text('ABC', { font: f, size: 10 })], 100, { measureCache: cache });
		line([text('ABC', { font: { ...f, id: '另一个字重' } })], 100, { measureCache: cache });
		expect(measure).toHaveBeenCalledTimes(3);
	});
	it('字素跨文本节点，组合、变体、旗帜、肤色与 ZWJ 不会被拆开', () => {
		const clusters = ['e\u0301', '葛\u{e0100}', '🇨🇳', '👩🏽‍🔬'];
		for (const options of [{}, { segmenter: new Intl.Segmenter('zh') }]) {
			const s = clusters.join(''),
				f = [text(s.slice(0, 1)), text(s.slice(1))];
			expect(readParagraph(f, options).sections[0]!.text).toEqual(clusters);
			const split = [f[0]!, edge('start', false), f[1]!, edge('end', false)];
			expect(readParagraph(split, options).sections[0]!.text).toEqual(clusters);
		}
	});
	it('孤引号、混合首尾、空引号、嵌套引号、拉丁撇号及破折号', () => {
		expect(full('甲“ABC”乙')).toEqual([]);
		expect(full('a“甲 B”z')).toEqual([1, 5]);
		expect(full('a‘B 甲’z')).toEqual([1, 5]);
		expect(full('“甲‘乙’丙”')).toEqual([0, 2, 4, 6]);
		expect(full('甲“”乙')).toEqual([]);
		expect(full('甲can’t乙')).toEqual([]);
		expect(full('甲“don’t”乙')).toEqual([]);
		expect(full('“ 甲')).toEqual([0]);
		expect(full('甲——乙')).toEqual([1, 2]);
		expect(full('A——乙')).toEqual([1, 2]);
		expect(full('甲——“A”')).toEqual([1, 2]);
		expect(full('A — B')).toEqual([]);
		expect(full('甲·乙')).toEqual([]);
		expect(
			line([text('甲“'), text('乙”')]).adjustments.filter((a) => a.kind === 'full-width'),
		).toHaveLength(2);
		expect(line([text('甲“乙”·丙', { fullWidth: false })]).adjustments).toEqual([]);
	});
	it('行内代码保持字体原宽，无挤压与自动间距；分隔符提供优先断点', () => {
		const s = '甲“乙”·丙，A';
		expect(line([text(s, { code: true })], 1).adjustments).toEqual([]);
		for (const ch of '/.-_?&=#@\\')
			expect(section(`aa${ch}bb`, { code: true }).rule[3]).toBe('分隔符');
		expect(section('aa:bb', { code: true }).rule[3]).toBe('紧急拆词');
		expect(section('甲乙', { code: true }).rule[1]).toBe('');
		expect(readParagraph([text('ri'), text('ver', { code: true })], {}).sections[0]!.rule[2]).toBe(
			'紧急拆词',
		);
	});
	it('整词原样放得下时不拆，超长才逐字素应急；非加性测量对子串仍精确', () => {
		const measure = (s: string) => (s.length > 1 ? 6 * s.length - 1 : 6);
		const f = text('abcdefgh', { font: { id: '塑形', tables: [], measure } });
		expect(
			typeset([text('甲'), f], { widths: 47, parameters: { emergency: 0 } }).lines.map(
				(l) => l.used,
			),
		).toEqual([16, 47]);
		const plan = typeset([f], { widths: 17 });
		expect(
			typeset([f, { kind: 'atom', width: 60, attachPrevious: true }], { widths: 47 }).lines.map(
				(l) => l.used,
			),
		).toEqual([107]);
		expect(plan.lines.map((l) => l.used)).toEqual([17, 17, 11]);
		expect(plan.lines.slice(0, -1).every((l) => l.costs.breakpoint === 100000)).toBe(true);
	});
});
describe('挤压与字距', () => {
	it('夹注与点号的全部相邻组合，右侧优先；行缘单计', () => {
		for (const a of ['《', '》', '，', '。'])
			for (const b of ['《', '》', '，', '。']) {
				const expected = a !== '《' ? [[1, 'right', -8]] : b === '《' ? [[2, 'left', -8]] : [];
				expect(ps(`甲${a}${b}乙`)).toEqual(expected);
			}
		expect(line([text('甲。」）乙')]).intrinsic).toBe(80);
		expect(line([text('甲。」）乙')]).natural).toBe(64);
		expect(line([text('《甲')], 24, { parameters: { trimOpening: false } }).compression).toEqual([
			0, 0, 0, 0,
		]);
		expect(ps('《甲。')).toEqual([
			[0, 'left', -8],
			[2, 'right', -8],
		]);
		for (const ch of ['—', '…', '～', '・']) expect(ps(`甲，${ch}《乙`)).toEqual([]);
		expect(line([text('《甲》')], 100, { parameters: { trimOpening: false } }).natural).toBe(40);
	});
	it('关闭第四档后句末点号始终全宽', () => {
		for (const s of ['甲。', '甲。》乙', '甲。乙']) {
			const l = line([text(s)], 1, { parameters: { shrinkStops: false } });
			expect(l.adjustments.some((a) => a.start.offset === 1)).toBe(false);
			expect(l.compression[3]).toBe(0);
		}
	});
	it('空白折叠、两种方向、中西与西文空格、原有换行', () => {
		expect(line([text(' \n甲 \t'), text('\r\n A  ')]).natural).toBeCloseTo(28);
		expect(mixed([text(' A甲B 3  乙 ')])).toHaveLength(3);
		expect(line([text('A B')]).natural).toBeCloseTo(22.4);
		expect(line([text('汉 A')]).slots).toBe(2);
		expect(line([text('A 汉')]).slots).toBe(1);
		for (const s of ['甲，A', 'A，甲', '《 A', 'A 》', 'A B', ' A ', '甲\t乙'])
			expect(mixed([text(s)])).toEqual([]);
		expect(mixed([text('A《甲》B')])).toHaveLength(2);
		for (const s of ['甲“ABC”乙', '近$98元', '水23℃凉', '占68%多'])
			expect(mixed([text(s)])).toHaveLength(2);
		expect(mixed([text('甲'), text('B', { code: true })])).toEqual([]);
		const f: Fragment[] = [
			text(' 甲 '),
			{ kind: 'break' },
			text('\n \t'),
			{ kind: 'break' },
			text(' 乙 '),
		];
		expect(
			typeset(f, { widths: [20, 30, 40] }).lines.map((l) => [l.used, l.available, l.break]),
		).toEqual([
			[16, 20, 'source'],
			[0, 30, 'source'],
			[16, 40, 'end'],
		]);
	});
	it('边框宽度贴内容；透明边传递相邻规则，屏障隔断', () => {
		for (const side of ['start', 'end'] as const) {
			expect(mixed([text('甲'), edge(side, true, 2), text('A')])).toEqual([]);
			expect(mixed([text('甲'), edge(side, false), text('A')])).toHaveLength(1);
			expect(line([text('甲，'), edge(side, true, 2), text('《乙')]).natural).toBe(66);
			expect(line([text('甲，'), edge(side, false), text('《乙')]).natural).toBe(56);
		}
		const f = [text('甲'), edge('start', true, 3), text('乙'), edge('end', true, 4), text('丙')];
		expect(typeset(f, { widths: 23 }).lines.map((l) => [l.used, l.end.fragment])).toEqual([
			[16, 1],
			[23, 4],
			[16, 5],
		]);
	});
	it('四档依次用尽，档内等量，到下限为止', () => {
		const f = [text('甲A B甲《乙・丙》丁，戊。己')],
			natural = line(f).natural;
		const caps = [6.4, 24, 8, 8];
		let used = 0;
		for (let t = 0; t < 4; t++) {
			const l = line(f, natural - used - 1);
			for (let k = 0; k < 4; k++)
				expect(l.compression[k]).toBeCloseTo(k < t ? caps[k]! : k === t ? 1 : 0);
			used += caps[t]!;
		}
		const tier1 = line(f, natural - 6.2)
			.adjustments.filter((a) => a.tier === 1)
			.map((a) => -a.delta)
			.sort((a, b) => a - b);
		expect(tier1[0]).toBeCloseTo(2);
		expect(tier1[1]).toBeCloseTo(2);
		expect(tier1[2]).toBeCloseTo(2.2);
		const tier2 = line(f, natural - 6.4 - 20)
			.adjustments.filter((a) => a.tier === 2)
			.map((a) => -a.delta)
			.sort((a, b) => a - b);
		for (const [i, v] of [4, 4, 6, 6].entries()) expect(tier2[i]).toBeCloseTo(v);
		const smallSpace = text('A B', {
			font: { ...font, id: '窄空格', measure: (s) => (s === ' ' ? 2 : 8) },
		});
		expect(line([smallSpace], 16).compression[0]).toBe(0);
	});
	it('不重复收侧、三个字号同时收相同像素', () => {
		const l = line([text('《甲，》乙。')], 5);
		const sides = l.adjustments
			.filter((a) => a.kind === 'punctuation')
			.map((a) => a.start.offset + a.side);
		expect(new Set(sides).size).toBe(sides.length);
		const f = [
			text('甲《乙', { size: 10 }),
			text('丙《丁', { size: 20 }),
			text('戊《己', { size: 30 }),
		];
		expect(
			line(f, line(f).natural - 18)
				.adjustments.filter((a) => a.tier === 2)
				.map((a) => -a.delta),
		).toEqual([5, 6.5, 6.5]);
	});
});
describe('方案与行宽', () => {
	it('非法行宽由入口拒绝，零宽仍可规划', () => {
		for (const widths of [[], -1, NaN, Infinity, [16, -1]]) {
			expect(() => typeset([text('甲')], { widths })).toThrow(RangeError);
		}
		expect(typeset([text('甲')], { widths: 0 }).lines[0]!.overflow).toBe(16);
	});
	it('原有换行参与整段规划，前段的行数可以换取后段版心', () => {
		const first: Fragment[] = [text('甲乙丙丁戊'), { kind: 'break' }];
		const p = typeset([...first, text('己庚')], { widths: [64, 16, 16, 32] });
		expect(p.lines.map((l) => [l.used, l.break])).toEqual([
			[48, 'forced'],
			[16, 'soft'],
			[16, 'source'],
			[32, 'end'],
		]);
		expect(p.cost).toBe(148);
		const atom = typeset([...first, { kind: 'atom', width: 32 }], { widths: [48, 32, 16, 64] });
		expect(atom.lines.map((l) => l.overflow)).toEqual([0, 0, 0, 0]);
		expect(atom.lines.at(-1)!.available).toBe(64);
		const linked: Fragment[] = [text('甲A'), { kind: 'break' }, text('乙丙')];
		// 甲A 的间距收 2 px，下一行只有乙，松紧跳变跨过原有换行。
		expect(typeset(linked, { widths: 26 }).lines.map((l) => l.costs.jump)).toEqual([0, 3, 0]);
		expect(
			typeset(linked, { widths: 26, parameters: { jump: 1000 } }).lines.map((l) => l.used),
		).toEqual([16, 8, 16, 16]);
	});
	it('紧急断点只给没有整词方案的词，按实际可达行宽判断', () => {
		const s = `a ${'b'.repeat(21)}`;
		const measure = vi.fn(font.measure);
		const p = typeset([text(s, { font: { ...font, measure } })], {
			widths: [160, 200],
			parameters: { emergency: 0 },
		});
		expect(p.lines.map((l) => l.used)).toEqual([8, 168]);
		expect(measure.mock.calls.map(([word]) => word).sort()).toEqual([' ', 'a', 'b'.repeat(21)]);
		const br: Fragment = { kind: 'break' };
		expect(
			typeset([text('甲'), br, text('abcdef')], { widths: [128, 16, 24] }).lines.map((l) => l.used),
		).toEqual([16, 16, 24, 8]);
		// 后面的独立原子必然溢出，仍要在同一次规划中保住放得下的长词。
		expect(
			typeset([text(s), br, { kind: 'atom', width: 300 }], {
				widths: [160, 200],
				parameters: { emergency: 0 },
			}).lines.map((l) => l.used),
		).toEqual([8, 168, 300]);
	});
	it('表外长词测量总量有界，保留最长可放前缀', () => {
		for (const [, s] of longWords()) {
			let calls = 0,
				units = 0;
			const measure = (part: string) => {
				calls++;
				units += part.length;
				return [...part].length * 8;
			};
			const p = typeset([text(s, { font: { id: '表外', tables: [], measure } })], { widths: 80 });
			expect(calls).toBeLessThanOrEqual(s.length * 2);
			expect(units).toBeLessThanOrEqual(s.length * 15);
			expect(p.lines).toHaveLength([...s].length / 10);
			expect(p.lines.every((l) => l.used === 80 && l.overflow === 0)).toBe(true);
		}
	});
	it('紧急拆词允许利用前文余量，避开孤立分隔符和窄行上的数字串', () => {
		for (const mode of ['justify', 'balance'] as const) {
			for (const [s, widths, expected] of [
				['甲abcde', 32, [28, 32]],
				['甲abcde乙fghij', 32, [28, 32, 28, 32]],
				['abc-def', 24, [16, 16, 24]],
				['abc/def/ghi', 24, [16, 16, 16, 16, 24]],
				['abc-def-ghi', 24, [16, 16, 16, 16, 24]],
				['abcd123', [32, 8, 32], [24, 8, 24]],
				['abcd123', [32, 8, 8, 32], [16, 8, 8, 24]],
			] as const) {
				const p = typeset([text(s)], { widths, mode });
				expect(
					p.lines.map((l) => l.used),
					s,
				).toEqual(expected);
				expect(p.lines.every((l) => !l.overflow && !l.orphan)).toBe(true);
			}
		}
	});
	it('变宽表外长词只测可达后继，回调和码元总量均受限', () => {
		const s = auditWord(10000);
		for (const widths of [80, [72, 80], [80, 72], [64, 72, 80], [64, 80, 72, 88, 80]]) {
			let calls = 0,
				units = 0;
			const measure = (part: string) => {
				calls++;
				units += part.length;
				return part.length * 8;
			};
			const p = typeset([text(s, { font: { ...font, measure } })], { widths });
			expect(calls).toBeLessThanOrEqual(s.length);
			expect(units).toBeLessThanOrEqual(10 * s.length);
			expect(p.lines.slice(0, -1).every((l) => l.used === l.available)).toBe(true);
			expect(p.lines.reduce((n, l) => n + l.used, 0)).toBe(8 * s.length);
		}
	});
	it('测量预算耗尽后按物理行贪心，优先保留分隔符断点', () => {
		// 窄行先耗尽次数，宽行先耗尽码元。两者均只多一个字母，能拼入前文时均衡模式会少用一行。
		for (const [width, prefix, length] of [
			[32, 'a/', 2001],
			[136, 'a/a/', 2007],
		] as const) {
			const s = prefix + auditWord(length);
			let calls = 0,
				units = 0;
			const measure = (part: string) => {
				calls++;
				units += part.length;
				return part.length * 8;
			};
			const p = typeset([text(s, { font: { ...font, measure } })], {
				widths: width,
				mode: 'balance',
			});
			expect(p.lines[0]!.end.offset).toBe(prefix.length);
			expect(p.lines).toHaveLength(1 + Math.ceil((length * 8) / width));
			expect(p.lines.reduce((n, l) => n + l.used, 0)).toBe(s.length * 8);
			expect(p.lines.every((l) => l.overflow === 0)).toBe(true);
			expect(calls).toBeLessThanOrEqual(s.length * 3);
			expect(units).toBeLessThanOrEqual(s.length * 26);
		}
	});
	it('密集分隔符的表外网址只测独立词段，跨行宽复用', () => {
		const parts = [
			'https://',
			'ab.',
			'cd/',
			'12.3/',
			...Array.from({ length: 500 }, (_, index) => `p${index}/`),
		];
		const measure = vi.fn((part: string) => part.length * 8 - 1);
		const prepared = prepareParagraph([text(parts.join(''), { font: { ...font, measure } })]);
		for (const widths of [88, 192, 320]) {
			const plan = planParagraph(prepared, { widths });
			expect(plan.lines.every((row) => !row.overflow)).toBe(true);
			expect(plan.lines.reduce((sum, row) => sum + row.used, 0)).toBeCloseTo(
				parts.join('').length * 8 - parts.length,
			);
		}
		expect(measure.mock.calls.map(([part]) => part)).toEqual(parts);
	});
	it('补距跟随前一个完整字素，即使后文已经进入另一行内元素', () => {
		const plan = line([text('甲e\u0301'), edge('start', false), text('乙'), edge('end', false)]);
		expect(plan.adjustments.map(({ start, end, side }) => [start, end, side])).toEqual([
			[{ fragment: 0, offset: 0 }, { fragment: 0, offset: 1 }, 'right'],
			[{ fragment: 0, offset: 1 }, { fragment: 1, offset: 0 }, 'right'],
		]);
	});
	it('普通长网址和连字符词首先沿分隔符断，协议和数字内部不可断', () => {
		for (const ch of '/-_.?&=#@\\') {
			const p = typeset([text(`ab${ch}cd`)], { widths: 24 });
			expect(p.lines.map((l) => [l.used, l.costs.breakpoint])).toEqual([
				[24, 6],
				[16, 0],
			]);
		}
		const url = 'https://ab.cd/ef-gh_ij?k=v&n=x#y';
		const p = typeset([text(url)], { widths: 64 });
		expect(p.lines[0]!.end.offset).toBe(8);
		expect(p.lines.slice(0, -1).every((l) => l.costs.breakpoint === 6)).toBe(true);
		expect(section('x://y').rule.slice(2, 5)).toEqual(['协议分隔', '协议分隔', '分隔符']);
		const small = typeset([text('abcdefgh-ab.cd')], { widths: 32 });
		expect(small.lines.map((l) => l.costs.breakpoint)).toEqual([100000, 100000, 6, 0]);
	});
	it('正文和代码分隔符分别计价，标题保留均衡偏好', () => {
		const parameters = { codeBreak: 3, separatorBreak: 5 };
		for (const code of [true, false]) {
			for (const s of ['ab/cd', 'ab@cd', 'ab\\cd']) {
				const f = [text(s, { code })];
				expect(typeset(f, { widths: 24 }).lines[0]!.costs.breakpoint).toBe(code ? 12 : 6);
				expect(typeset(f, { widths: 24, parameters }).lines[0]!.costs.breakpoint).toBe(
					code ? 3 : 5,
				);
			}
		}
		expect(
			typeset([text('甲file.name乙')], { widths: 96, mode: 'balance' }).lines.map((l) => l.used),
		).toEqual([60, 52]);
		expect(typeset([text('甲甲甲甲甲foo/bar/baz乙')], { widths: 88 }).quality.orphans).toBe(0);
		expect(
			typeset([text('安装foo-bar扩展')], { widths: 96, mode: 'balance' }).lines[0]!.end.offset,
		).toBe(9);
	});
	it('比例宽标点在行缘、相邻位置和各档的可收量都是零', () => {
		const f = (s: string, w: number) =>
			text(s, {
				font: { id: '窄标点', tables: [], measure: (ch) => (/\p{P}/u.test(ch) ? w : 16) },
			});
		expect(typeset([f('甲乙。', 1)], { widths: 25 }).lines.map((l) => l.used)).toEqual([16, 17]);
		for (const s of ['《甲。', '甲，》乙', '甲《《乙', '甲・乙', '甲，乙。丙']) {
			const l = line([f(s, 1)], 0);
			expect(l.adjustments).toEqual([]);
			expect(l.compression).toEqual([0, 0, 0, 0]);
		}
		expect(line([f('甲。', 15.981)]).natural).toBeCloseTo(23.981);
		expect(line([f('甲。', 15.979)]).natural).toBeCloseTo(31.979);
	});
	it('嵌套空盒随前文，段首随下文，外层结束边随本元素内容', () => {
		const start = (w: number) => edge('start', true, w),
			end = (w: number) => edge('end', true, w);
		const f = [start(2), text('甲'), start(3), end(4), end(5), text('乙')];
		expect(
			typeset(f, { widths: 28 }).lines.map((l) => [l.used, l.overflow, l.end.fragment]),
		).toEqual([
			[30, 2, 5],
			[16, 0, 6],
		]);
		const empty = [start(2), start(3), text(''), end(4), end(5)];
		expect(typeset([...empty, text('甲乙')], { widths: 28 }).lines.map((l) => l.used)).toEqual([
			30, 16,
		]);
		expect(typeset(empty, { widths: 10 }).lines.map((l) => [l.used, l.overflow])).toEqual([
			[14, 4],
		]);
		expect(
			typeset([text('甲'), ...empty, start(6), text('乙'), end(7)], { widths: 30 }).lines.map(
				(l) => [l.used, l.end.fragment],
			),
		).toEqual([
			[30, 6],
			[29, 9],
		]);
	});
	it('嵌套透明空盒不占祖先开始边，原有换行与行首均保留屏障', () => {
		const start = edge('start', true, 5);
		const f = [
			text('甲'),
			start,
			edge('start', false),
			edge('end', false),
			text('乙'),
			edge('end', true, 1),
		];
		expect(
			typeset(f, { widths: [16, 22] }).lines.map((l) => [l.natural, l.end.fragment, l.overflow]),
		).toEqual([
			[16, 1, 0],
			[22, 6, 0],
		]);
		const left = edge('start', true, 2),
			right = edge('end', true, 2);
		const p = typeset([text('甲。'), left, { kind: 'break' }, text('乙'), right], { widths: 100 });
		expect(p.lines.map((l) => l.natural)).toEqual([34, 18]);
		expect(p.lines[0]!.adjustments).toEqual([]);
		expect(line([left, text('《甲'), right]).natural).toBe(36);
	});
	it('完整表外短词计入窗口下界，重复短词只量一次词和空格', () => {
		const measure = vi.fn((s: string) => s.length * 8);
		const f = [text('ab '.repeat(4000), { font: { ...font, measure } })];
		const p = readParagraph(f, {}),
			g = new Geometry(p.sections[0]!, p);
		expect(g.min[8000]).toBe(64000);
		expect(g.min[8000]! - g.min[7990]!).toBe(80);
		const result = typeset(f, { widths: 80 });
		expect(result.lines).toHaveLength(1000);
		expect(measure.mock.calls.map(([s]) => s)).toEqual(['ab', ' ', 'ab', ' ']);
	});
	it('强断容差两侧分别保留强断和软断', () => {
		const f: Fragment[] = [text('甲乙'), { kind: 'atom', width: 95 }];
		expect(
			[31.981, 31.979].map((w) => typeset(f, { widths: [w, 16, 100] }).lines[0]!.break),
		).toEqual(['forced', 'soft']);
	});
	it('引号配对跨屏障，代码引号不进配对栈', () => {
		// 两个外邻都是西文，落单判断会双双保留比例宽；只有配对成功才会同时转全宽。
		const surrounded = [
			text('x“'),
			edge('start', true, 2),
			text('A乙'),
			edge('end', true, 2),
			text('”z'),
		];
		expect(
			line(surrounded)
				.adjustments.filter((a) => a.kind === 'full-width')
				.map((a) => a.start),
		).toEqual([
			{ fragment: 0, offset: 1 },
			{ fragment: 4, offset: 0 },
		]);
		const f = [
			text('甲“'),
			edge('start', true, 2),
			text('A”', { code: true }),
			text('乙'),
			edge('end', true, 2),
			text('”'),
		];
		expect(
			line(f)
				.adjustments.filter((a) => a.kind === 'full-width')
				.map((a) => a.start),
		).toEqual([
			{ fragment: 0, offset: 1 },
			{ fragment: 5, offset: 0 },
		]);
		expect(
			line([
				text('甲“'),
				edge('start', true, 2),
				text('A乙'),
				edge('end', true, 2),
				text('”'),
			]).adjustments.filter((a) => a.kind === 'full-width'),
		).toHaveLength(2);
	});
	it('缺少全局切分器时即使简单正文也须注入，复杂簇使用注入结果', () => {
		const segmenter = new Intl.Segmenter('zh');
		const segment = vi.fn(segmenter.segment.bind(segmenter));
		vi.stubGlobal('Intl', {});
		try {
			expect(() => typeset([text('甲乙')], { widths: 16 })).toThrow(/Intl\.Segmenter/u);
			expect(typeset([text('क्ष')], { widths: 8, segmenter: { segment } }).lines).toHaveLength(1);
			readParagraph([text('甲乙')], { segmenter: { segment } });
			expect(segment).toHaveBeenCalledTimes(2);
		} finally {
			vi.unstubAllGlobals();
		}
	});
	it('默认与注入字素路径的断点与调整都落在完整簇之间', () => {
		const clusters = [
			'कि',
			'क्ष',
			'क्‍ष',
			'กำ',
			'\u0600A',
			'甲\u200c',
			'乙\u200d',
			'葛\ufe00',
			'葛\u{e0100}',
			'e\u0301',
			'👩🏽‍🔬',
			'\u1100\u1161\u11a8',
			'\ua960\u1161',
			'가\u11a8',
		];
		for (const options of [{}, { segmenter: new Intl.Segmenter('zh') }]) {
			for (const cluster of clusters) {
				const f = [text(cluster.slice(0, 1)), text(`${cluster.slice(1)}乙`)];
				expect(readParagraph(f, options).sections[0]!.text).toEqual([cluster, '乙']);
				const p = typeset(f, { widths: 16, ...options });
				expect(p.lines[0]!.end).toEqual({ fragment: 1, offset: cluster.length - 1 });
			}
			const l = typeset([text('甲\r'), text('\nA')], { widths: 100, ...options }).lines[0]!;
			expect(l.adjustments.map((a) => [a.start, a.end])).toEqual([
				[
					{ fragment: 0, offset: 1 },
					{ fragment: 1, offset: 1 },
				],
			]);
		}
	});
	it('均衡标题在冒号后断，也会避开过短的首行', () => {
		for (const [s, w, first] of [
			['给博客写一个排版引擎：从断行到标点挤压', 432, '给博客写一个排版引擎：'],
			['啊，后面很长很长的一句', 216, '啊，后面很长'],
		] as const) {
			const p = typeset([text(s, { size: 36 })], { widths: w, mode: 'balance' });
			expect(p.lines).toHaveLength(2);
			expect(s.slice(0, p.lines[0]!.end.offset)).toBe(first);
			const hinted = typeset([text(s, { size: 36 })], { widths: w, mode: 'balance', wordEnds: [] });
			expect(hinted.lines[0]!.costs.breakpoint).toBe(first.endsWith('：') ? 6 : 7.5);
		}
	});
	it('像素容差只用于可行性，实际墨盒宽度与空余照实记录', () => {
		const within = typeset([text('甲')], { widths: 15.981 }).lines[0]!;
		expect(within.used).toBe(16);
		expect(within.overflow).toBe(0);
		expect(typeset([text('甲')], { widths: 15.979 }).lines[0]!.overflow).toBeCloseTo(0.021);
	});
	it('质量指标逐行复算，末行留白不计入单份拉伸', () => {
		const p = typeset([text('甲乙，丙丁戊己庚辛。壬癸子丑寅卯辰巳午未')], { widths: 57 });
		const before = p.lines.slice(0, -1);
		expect(p.quality.maxPerSlot).toBe(Math.max(...before.map((l) => l.perSlot)));
		const density = p.lines
			.filter((l) => l.break === 'soft' || l.compression.some((v) => v > 0))
			.map((l) => (l.used - l.natural) / Math.max(1, l.slots) + l.perSlot);
		const mean = density.reduce((s, v) => s + v, 0) / density.length;
		expect(p.quality.tightnessDeviation).toBeCloseTo(
			Math.sqrt(density.reduce((s, v) => s + (v - mean) ** 2, 0) / density.length),
		);
		for (let i = 0; i < 4; i++)
			expect(p.quality.tierLines[i]).toBe(p.lines.filter((l) => l.compression[i]! > 0).length);
		expect(p.lines.at(-1)!.perSlot).toBe(0);
	});
	it('末行孤字含一个点号，正常正文会拉下前字', () => {
		for (const s of ['甲乙丙丁戊', '甲乙丙丁戊。', '甲乙丙丁戊。》', '甲乙丙丁戊。》！']) {
			const f = [text(s)];
			expect(typeset(f, { widths: 64 }).quality.orphans).toBe(0);
			expect(typeset(f, { widths: 64, parameters: { orphan: 0 } }).quality.orphans).toBe(1);
		}
	});
	it('只有接得下下一整行时才强断；原有换行之前无伸展代价', () => {
		const f: Fragment[] = [text('甲乙'), { kind: 'atom', width: 95 }];
		const p = typeset(f, { widths: [90, 16, 100] });
		expect(p.lines.map((l) => l.break)).toEqual(['forced', 'soft', 'end']);
		// 8 + 6.4 + 8 = 22.4，16 px 版心内用普通断点即可。
		expect(typeset([text('X Y')], { widths: 16 }).lines.map((l) => l.break)).toEqual([
			'soft',
			'end',
		]);
		expect(
			typeset([text('甲'), { kind: 'break' }, text('乙')], { widths: 100 }).lines[0]!.costs.stretch,
		).toBe(0);
	});
	it('均衡取最少行数，所有内部断点强断，分词与标点偏好可注入', () => {
		const f = [text('一二三四五六七')];
		const p = typeset(f, { widths: 80, mode: 'balance', wordEnds: [{ fragment: 0, offset: 3 }] });
		expect(p.lines.map((l) => [l.used, l.break, l.perSlot])).toEqual([
			[48, 'forced', 0],
			[64, 'end', 0],
		]);
		const q = typeset([text('甲乙，丙丁戊')], { widths: 64, mode: 'balance' });
		expect(q.lines[0]!.end.offset).toBe(3);
	});
	it('同一准备结果可重排；纯文本解释逐行标出操作与断点', () => {
		const f = [text('《天，地》A甲乙丙丁')],
			p = prepareParagraph(f);
		const a = planParagraph(p, { widths: [32, 48, 64] });
		expect(a.lines.map((l) => l.available).slice(0, 3)).toEqual([32, 48, 64]);
		expect(planParagraph(p, { widths: [32, 48, 64] })).toEqual(a);
		expect(explain(a).split('\n')).toHaveLength(a.lines.length);
		expect(explain(a)).toContain('〔左-8〕');
	});
});
