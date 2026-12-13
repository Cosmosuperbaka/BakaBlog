/** biome-ignore-all lint/style/noNonNullAssertion: 候选下标只取自本区间。 */
import { Evaluation, evaluate, type Geometry } from './line.ts';
import { joined, K } from './prepare.ts';
import { WORD_BREAK_AFTER } from './punctuation.ts';

type Fits = (s: number, e: number, w: number) => boolean;
export type Edges = Map<number, number[]>[];
export const exhausted = Symbol('紧急候选测量预算用尽');

function probe(g: Geometry, limited: boolean): Fits {
	const out = new Evaluation();
	// 仅预算可选的子串探测。按可见字素的 UTF-16 长度记账，不让透明空元素影响预算。
	const offsets = [0];
	if (limited && g.hasShaping) {
		for (const text of g.a.text) offsets.push(offsets.at(-1)! + text.length);
	}
	const length = offsets.at(-1)!;
	let calls = 64 + 2 * length,
		units = 512 + 16 * length;
	return (s, e, w) => {
		if (limited && g.hasShaping && (g.penalties[s] === 4 || g.penalties[e] === 4)) {
			units -= offsets[e]! - offsets[s]!;
			if (--calls < 0 || units < 0) throw exhausted;
		}
		evaluate(g, s, e, w, -1, out);
		return !out.overflow;
	};
}

// 分隔符之间的词段能独占一行时，就算旁边粘着超宽原子也保住整词。
function choices(g: Geometry, start: number, end: number, w: number, fits: Fits) {
	const cuts: number[] = [];
	for (let i = start; i < end; ) {
		let j = i + 1;
		if (g.a.kind[i] === K.word) {
			while (j < end && g.a.kind[j] === K.word && joined(g.a, j)) j++;
			if (j > i + 1 && !fits(i, j, w)) {
				for (let k = i + 1; k < j; k++) if (g.penalties[k] === 4) cuts.push(k);
			}
		}
		i = j;
	}
	cuts.push(end);
	return cuts;
}

// 只测逐步加倍的前缀，再在最后一段二分。第一个合法断点也放不下时，仍须向前推进。
function longest(s: number, cuts: number[], w: number, fits: Fits) {
	let low = 0,
		high = cuts.length;
	while (low < high) {
		const mid = (low + high) >>> 1;
		if (cuts[mid]! <= s) low = mid + 1;
		else high = mid;
	}
	const first = low;
	let step = 1;
	high = first;
	while (fits(s, cuts[high]!, w)) {
		if (high === cuts.length - 1) return high;
		low = high + 1;
		high = Math.min(first + step, cuts.length - 1);
		step *= 2;
	}
	while (low < high) {
		const mid = (low + high) >>> 1;
		if (fits(s, cuts[mid]!, w)) low = mid + 1;
		else high = mid;
	}
	return Math.max(first, low - 1);
}

/** 普通断法溢出后才生成。空数组表示从这个阶段的词内起点可以接回普通断点。 */
export function emergencyEdges(
	g: Geometry,
	widths: readonly number[],
	firstSection: boolean,
): Edges {
	const edges: Edges = widths.map(() => new Map());
	const fits = probe(g, true);
	const last = widths.length - 1;
	for (let t = 1; t < g.points.length; t++) {
		const start = g.points[t - 1]!,
			end = g.points[t]!;
		if (end === start + 1) continue;
		const byWidth = new Map<number, number[]>();
		let wholeWord: number[] | undefined;
		const queue: [number, number][] = [];
		function extend(s: number, phase: number) {
			const w = widths[phase]!;
			let cuts = wholeWord ?? byWidth.get(w);
			if (!cuts) {
				cuts = choices(g, start, end, w, fits);
				// 只有一个超长塑形词时，换版心不必重新生成同一份合法字素边界。
				if (g.a.shaped[start]?.end === end) wholeWord = cuts;
				else byWidth.set(w, cuts);
			}
			if (cuts.length === 1) return;
			const index = longest(s, cuts, w, fits);
			const e = cuts[index]!;
			if (e === end || (s < start && !fits(s, e, w))) return;
			const next = Math.min(phase + 1, last);
			const splits = [e];
			// 最多前瞻三个变宽阶段。给窄行留出能独立成行的单元，避免把数字串直接推上窄行。
			let back = Number(e + 1 === end && WORD_BREAK_AFTER.includes(g.a.text[e]!));
			const ahead = Math.min(3, last - next);
			for (let i = 0; i < ahead && index + i + 1 < cuts.length; i++) {
				if (!fits(cuts[index + i]!, cuts[index + i + 1]!, widths[next + i]!)) {
					back = ahead;
					break;
				}
			}
			for (let i = 1; i <= back && index >= i; i++) {
				const previous = cuts[index - i]!;
				if (previous <= s) break;
				if (!fits(s, previous, w)) continue;
				splits.push(previous);
			}
			edges[phase]!.set(s, splits);
			for (const point of splits) {
				if (edges[next]!.has(point)) continue;
				edges[next]!.set(point, []);
				queue.push([point, next]);
			}
		}
		for (let phase = 0; phase <= last; phase++) {
			const w = widths[phase]!;
			if ((firstSection && phase > start) || fits(start, end, w)) continue;
			extend(start, phase);
			// 已经必须拆的词也可以从有前文的一行开始。普通后继仍参与比较。
			if (!edges[phase]!.has(start)) continue;
			for (let i = t - 2; i >= 0; i--) {
				const s = g.points[i]!;
				if (g.min[start]! - g.min[s]! > w + g.p.params.tolerance) break;
				if (fits(s, start, w)) extend(s, phase);
			}
		}
		for (const [s, phase] of queue) extend(s, phase);
	}
	return edges;
}

/** 预算耗尽后只走实际物理行。先取最远普通断点，连下一个分隔符也到不了才拆词。 */
export function greedySection(g: Geometry, widths: readonly number[], line: number) {
	const fits = probe(g, false);
	const points = [0];
	let s = 0,
		i = 1;
	let cuts: number[] | undefined;
	while (i < g.points.length) {
		const w = widths[Math.min(line++, widths.length - 1)]!;
		const end = g.points[i]!;
		if (!cuts && !fits(s, end, w)) cuts = choices(g, s, end, w, fits);
		let e = cuts ? cuts[longest(s, cuts, w, fits)]! : end;
		if (e === end) {
			cuts = undefined;
			i++;
			while (i < g.points.length && fits(s, g.points[i]!, w)) e = g.points[i++]!;
		}
		points.push(e);
		s = e;
	}
	return points;
}
