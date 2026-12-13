/** biome-ignore-all lint/style/noNonNullAssertion: 列下标由同一次切分或已检查的区间给出。 */
import { expect, it } from 'vitest';
import { defaults, type Fragment, type Parameters, type Position, typeset } from './index.ts';
import { readParagraph } from './prepare.ts';

const font = {
	id: '穷举字宽',
	tables: [
		{
			unitsPerEm: 2,
			advances: [
				[0, 128, 1],
				[0x2000, 60000, 2],
			] as const,
		},
	],
	measure: () => 16,
};
const text = (s: string): Fragment => ({ kind: 'text', text: s, font, size: 16 });
function random(seed: number) {
	return (n: number) => {
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
		return Math.floor((seed / 4294967296) * n);
	};
}
it('任意位置插入嵌套透明空元素，去掉源坐标后的几何与断法不变', () => {
	const pick = random(912);
	const start: Fragment = { kind: 'edge', side: 'start', width: 0, barrier: false };
	const end: Fragment = { ...start, side: 'end' };
	const original: Fragment[] = [
		text('甲'),
		{ ...start, width: 5, barrier: true },
		text('乙。'),
		{ kind: 'break' },
		text('《丙'),
		{ ...end, width: 1, barrier: true },
		text('甲'),
		{ kind: 'text', text: '·', font, size: 16, fullWidth: true },
		text('A'),
		text('e'),
		text('\u0301丁'),
	];
	for (let trial = 0; trial < 100; trial++) {
		const fragments = [...original],
			widths = [16 + pick(45), 20 + pick(40)];
		for (let i = 0; i < 5; i++)
			fragments.splice(pick(fragments.length + 1), 0, start, start, end, end);
		function shape(f: Fragment[]) {
			const offsets = [0];
			for (const part of f)
				offsets.push(
					offsets.at(-1)! +
						(part.kind === 'text' ? part.text.length : Number(part.kind !== 'edge')),
				);
			const offset = (p: Position) => offsets[p.fragment]! + p.offset;
			return typeset(f, { widths }).lines.map(({ start, end, adjustments, ...line }) => ({
				...line,
				start: offset(start),
				end: offset(end),
				adjustments: adjustments.map(({ start, end, ...a }) => ({
					...a,
					start: offset(start),
					end: offset(end),
				})),
			}));
		}
		expect(shape(fragments)).toEqual(shape(original));
	}
});

it('小规模独立枚举紧急断点，可行的变宽数字混排没有溢出', () => {
	function feasible(s: string, widths: number[], start = 0, line = 0): boolean {
		if (start === s.length) return true;
		const capacity = widths[Math.min(line, widths.length - 1)]!;
		for (let end = start + 1; end <= s.length && (end - start) * 8 <= capacity; end++) {
			if (s[end - 1] === '1' && s[end] === '1') continue;
			if (feasible(s, widths, end, line + 1)) return true;
		}
		return false;
	}
	for (let bits = 0; bits < 128; bits++) {
		const s = Array.from({ length: 7 }, (_, i) => (bits & (1 << i) ? '1' : 'a')).join('');
		for (const widths of [
			[32, 8, 32],
			[24, 8, 8, 24],
			[24, 16, 32],
			[16, 24, 8, 32],
		]) {
			if (!feasible(s, widths)) continue;
			const p = typeset([text(s)], { widths });
			expect(
				p.lines.every((l) => !l.overflow),
				s,
			).toBe(true);
			for (const l of p.lines.slice(0, -1))
				expect(s.slice(l.end.offset - 1, l.end.offset + 1)).not.toBe('11');
		}
	}
});

const closing = (ch: string) => '》，。'.includes(ch);
const punct = (ch: string) => '《》，。'.includes(ch);
/** 独立逐字算账：不使用引擎的分类、断点、前缀和、候选窗口或行评分函数。 */
function score(
	chars: string[],
	s: number,
	e: number,
	w: number,
	q: Parameters,
	previous: number,
	target: number,
) {
	const last = e === chars.length,
		capacities = [0, 0, 0, 0];
	let natural = 0,
		slots = 0;
	for (let i = s; i < e; i++) {
		const ch = chars[i]!,
			left = i === s ? '' : chars[i - 1]!,
			right = i + 1 === e ? '' : chars[i + 1]!;
		const western = ch === '3';
		natural += western ? 8 : 16;
		if (left) {
			if (left !== '3') slots++;
			if ((western && '甲乙》'.includes(left)) || (left === '3' && '甲乙《'.includes(ch))) {
				natural += q.mixedGap * 16;
				capacities[0]! += (q.mixedGap - q.mixedMin) * 16;
			}
		}
		if (!punct(ch)) continue;
		const enabled = ch !== '。' || q.shrinkStops;
		const rightDiscount = enabled && closing(ch) && (!right || punct(right));
		const leftDiscount =
			ch === '《' &&
			((!left && q.trimOpening) ||
				(left && punct(left) && (!closing(left) || (left === '。' && !q.shrinkStops))));
		if (rightDiscount || leftDiscount) natural -= 8;
		else if (enabled && !(i === s && ch === '《'))
			capacities[ch === '，' ? 2 : ch === '。' ? 3 : 1]! += 8;
	}
	let missing = Math.max(0, natural - w),
		compression = 0;
	for (let i = 0; i < 4; i++) {
		const amount = Math.min(missing, capacities[i]!);
		missing -= amount;
		compression += (q.compression[i]! * amount) / 16;
	}
	if (missing > q.tolerance) return;
	const balanced = target >= 0,
		used = Math.min(w, natural) + missing,
		slack = Math.max(0, w - natural);
	const r = last || balanced ? 0 : slack / (16 * Math.max(1, slots));
	const fitness = natural > used ? 1 : r > 0 && r >= q.looseAt ? 2 : 0;
	const orphan = last && s > 0 && chars.slice(s, e).filter((ch) => !punct(ch)).length <= 1;
	const penalty = !last && chars[e - 1] === '3' && '甲乙'.includes(chars[e]!) ? q.digitHan : 0;
	const cost =
		q.lineCost +
		compression +
		q.stretch * r ** 3 +
		(orphan ? q.orphan : 0) +
		penalty +
		(previous * fitness === 2 ? q.jump : 0) +
		(balanced
			? q.balance * ((used - target) / 16) ** 2 +
				(!last && !punct(chars[e - 1]!) ? q.nonPunctuation : 0)
			: 0);
	return { cost, fitness, orphan };
}
it('随机短段逐一枚举全部合法断法；变宽、邻行松紧、末行与均衡的全局最小值一致', () => {
	const pick = random(0x351ac);
	let compared = 0;
	for (let sample = 0; sample < 800; sample++) {
		const chars = Array.from({ length: 3 + pick(9) }, () => [...'甲乙3《》，。'][pick(7)]!);
		const widths = [28 + pick(42), 25 + pick(50), 32 + pick(48)],
			balanced = sample % 2 === 0;
		const q = {
			...defaults,
			trimOpening: !!pick(2),
			shrinkStops: !!pick(2),
			jump: pick(16),
			looseAt: pick(5) / 16,
		};
		const paths: number[][] = [];
		function enumerate(s: number, ends: number[]) {
			if (s === chars.length) {
				paths.push(ends);
				return;
			}
			const w = widths[Math.min(2, ends.length)]!;
			for (let e = s + 1; e <= chars.length; e++) {
				if (
					e < chars.length &&
					(chars[e - 1] === '《' ||
						closing(chars[e]!) ||
						(chars[e] === '3' &&
							(chars[e - 1] === '3' || (chars[e - 1] === '，' && chars[e - 2] === '3'))))
				)
					continue;
				if (score(chars, s, e, w, q, 0, -1)) enumerate(e, [...ends, e]);
			}
		}
		enumerate(0, []);
		if (!paths.length) continue;
		const minLines = Math.min(...paths.map((v) => v.length));
		const whole = chars.reduce((sum, ch, i) => {
			const left = chars[i - 1];
			const discount =
				left &&
				punct(left) &&
				punct(ch) &&
				((closing(left) && (left !== '。' || q.shrinkStops)) || ch === '《')
					? 8
					: 0;
			const gap =
				left && ((ch === '3' && '甲乙》'.includes(left)) || (left === '3' && '甲乙《'.includes(ch)))
					? 4
					: 0;
			return sum + (ch === '3' ? 8 : 16) + gap - discount;
		}, 0);
		let best = Infinity,
			bestOrphans = Infinity;
		for (const path of paths) {
			if (balanced && path.length !== minLines) continue;
			let sum = 0,
				prev = 0,
				s = 0,
				orphans = 0;
			for (const [i, e] of path.entries()) {
				const v = score(
					chars,
					s,
					e,
					widths[Math.min(i, 2)]!,
					q,
					prev,
					balanced ? whole / minLines : -1,
				)!;
				sum += v.cost;
				prev = v.fitness;
				s = e;
				if (v.orphan) orphans++;
			}
			if (balanced && orphans < bestOrphans) {
				best = Infinity;
				bestOrphans = orphans;
			}
			if (!balanced || orphans === bestOrphans) best = Math.min(best, sum);
		}
		const plan = typeset([text(chars.join(''))], {
			widths,
			mode: balanced ? 'balance' : 'justify',
			parameters: q,
		});
		expect(plan.cost, JSON.stringify({ chars, widths, balanced, q })).toBeCloseTo(best, 7);
		compared++;
	}
	expect(compared).toBeGreaterThan(500);
});
it('独立穷举含原有换行的整段，两个模式共用物理行号与强制断点', () => {
	const pick = random(0x681c);
	for (let sample = 0; sample < 120; sample++) {
		const lengths = [1 + pick(5), pick(4), 1 + pick(5)];
		const widths = [1 + pick(4), 1 + pick(3), 1 + pick(4), 1 + pick(4)];
		const paths: number[][] = [];
		function enumerate(section: number, left: number, rows: number[]) {
			if (section === lengths.length) {
				paths.push(rows);
				return;
			}
			const w = widths[Math.min(rows.length, widths.length - 1)]!;
			for (let used = Number(left > 0); used <= Math.min(left, w); used++) {
				if (used === left) enumerate(section + 1, lengths[section + 1] ?? 0, [...rows, used]);
				else enumerate(section, left - used, [...rows, used]);
			}
		}
		enumerate(0, lengths[0]!, []);
		const minimum = Math.min(...paths.map((path) => path.length));
		const target = lengths.reduce((a, b) => a + b, 0) / minimum;
		const balanced = sample % 2 === 0;
		let best = Infinity,
			fewestOrphans = Infinity;
		for (const path of paths) {
			if (balanced && path.length !== minimum) continue;
			let cost = path.length,
				orphans = 0,
				section = 0,
				taken = 0;
			for (const [row, used] of path.entries()) {
				taken += used;
				const last = taken === lengths[section];
				if (balanced)
					cost += defaults.balance * (used - target) ** 2 + (last ? 0 : defaults.nonPunctuation);
				else if (!last)
					cost +=
						defaults.stretch * ((widths[Math.min(row, 3)]! - used) / Math.max(1, used - 1)) ** 3;
				if (last) {
					if (used === 1 && taken > 1) {
						orphans++;
						cost += defaults.orphan;
					}
					section++;
					taken = 0;
				}
			}
			if (balanced && orphans > fewestOrphans) continue;
			if (balanced && orphans < fewestOrphans) {
				best = Infinity;
				fewestOrphans = orphans;
			}
			best = Math.min(best, cost);
		}
		const fragments: Fragment[] = [];
		for (const [i, n] of lengths.entries()) {
			if (i) fragments.push({ kind: 'break' });
			fragments.push(text('甲'.repeat(n)));
		}
		const p = typeset(fragments, {
			widths: widths.map((w) => 16 * w),
			mode: balanced ? 'balance' : 'justify',
		});
		expect(p.cost, JSON.stringify({ lengths, widths, balanced })).toBeCloseTo(best, 7);
	}
});
it('随机富文本位置逐码元覆盖、可行性、硬边界、挤压守恒与确定性', () => {
	const pick = random(0xbace),
		atoms = [
			'甲',
			'乙',
			'《书》',
			'2026%',
			'——',
			'……',
			'—',
			'A',
			'汉\u2060字',
			'x\u00a0y',
			'e\u0301',
			'甲“乙”',
			'🌿',
			'  \t',
		];
	for (let n = 0; n < 250; n++) {
		// 这一组字体的原字形宽度已知，独立按源串算账，包括被 fwid 替换前的比例宽引号。
		const raw = (ch: string) =>
			ch === '\u0301' ? 0 : ch === ' ' ? 6.4 : /[\x21-\x7e“”]/u.test(ch) ? 8 : 16;
		const measure = (s: string) => [...s].reduce((sum, ch) => sum + raw(ch), 0);
		const f: Fragment[] = Array.from({ length: 5 + pick(12) }, () => ({
			kind: 'text',
			text: atoms[pick(atoms.length)]!,
			size: 16,
			fullWidth: true,
			font: { id: '性质测试', tables: [], measure },
		}));
		f.splice(pick(f.length), 0, { kind: 'break' });
		f.splice(pick(f.length), 0, { kind: 'atom', width: 20 });
		const opt = { widths: [84 + pick(36), 128 + pick(50)] },
			p = typeset(f, opt);
		expect(typeset(f, opt)).toEqual(p);
		const chunks = f.map((t) => (t.kind === 'text' ? t.text : t.kind === 'break' ? '\n' : '▣')),
			total = chunks.join('');
		const start = (p: Position) => chunks.slice(0, p.fragment).join('').length + p.offset;
		const boundaries = new Set([...new Intl.Segmenter('zh').segment(total)].map((v) => v.index));
		boundaries.add(total.length);
		let offset = 0;
		for (const l of p.lines) {
			expect(start(l.start)).toBe(offset);
			offset = start(l.end);
			const part = total.slice(start(l.start), offset);
			expect(boundaries.has(offset)).toBe(true);
			for (const adjustment of l.adjustments) {
				for (const at of [start(adjustment.start), start(adjustment.end)]) {
					expect(at).toBeGreaterThanOrEqual(start(l.start));
					expect(at).toBeLessThanOrEqual(offset);
					expect(boundaries.has(at)).toBe(true);
				}
			}
			const visible = part
				.replaceAll('\u2060', '')
				.replace(/[ \t\r\n\f]+/gu, ' ')
				.replace(/^ | $/gu, '');
			const rawWidth = [...visible].reduce((sum, ch) => sum + (ch === '▣' ? 20 : raw(ch)), 0);
			const zero = l.adjustments.filter((a) => a.tier === 0).reduce((sum, a) => sum + a.delta, 0);
			expect(l.intrinsic).toBeCloseTo(rawWidth);
			expect(l.natural).toBeCloseTo(rawWidth + zero);
			expect(l.used).toBeCloseTo(l.natural - l.compression.reduce((a, b) => a + b, 0));
			expect(l.intrinsic + l.adjustments.reduce((sum, a) => sum + a.delta, 0)).toBeCloseTo(l.used);
			if (l.overflow) {
				// 随机拼接的 NBSP 链可能比整行还宽。核实整个溢出区间内部确无合法断点。
				expect(l.overflow).toBeCloseTo(l.used - l.available);
				const legal = ['', '分隔符', '数字接汉字', '破折省略避头'];
				for (const a of readParagraph(f, {}).sections) {
					for (let i = 1; i < a.cut.length; i++) {
						if (a.cut[i]! <= start(l.start) || a.cut[i]! >= offset) continue;
						expect(legal).not.toContain(a.rule[i]);
					}
				}
			} else expect(l.used).toBeLessThanOrEqual(l.available + 0.020001);
			for (let t = 1; t <= 4; t++)
				expect(
					-l.adjustments.filter((a) => a.tier === t).reduce((s, a) => s + a.delta, 0),
				).toBeCloseTo(l.compression[t - 1]!);
			if (l.break === 'soft' || l.break === 'forced') {
				expect(part.trimEnd()).not.toMatch(/《$/u);
				for (const ch of ['—', '…'])
					if (total[offset] === ch) {
						let begin = offset;
						while (begin > 0 && total[begin - 1] === ch) begin--;
						expect((offset - begin) % 2).toBe(0);
					}
				expect(total.slice(offset).trimStart()).not.toMatch(/^(?:[》%]|\u0301)/u);
				expect(total.slice(offset - 1, offset + 1)).not.toMatch(/\d\d|\d%|[\u2060\u00a0]/u);
			}
		}
		expect(offset).toBe(total.length);
	}
});
