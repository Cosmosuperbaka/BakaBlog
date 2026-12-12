/** biome-ignore-all lint/style/noNonNullAssertion: 列下标由同一次切分或已检查的区间给出。 */
import { emergencyEdges } from './emergency.ts';
import { Evaluation, evaluate, Geometry, materialize } from './line.ts';
import type { Fragment, LayoutOptions, Line, Plan, PrepareOptions } from './model.ts';
import { readParagraph } from './prepare.ts';

const data = Symbol('排版准备结果');
export function prepareParagraph(fragments: readonly Fragment[], options: PrepareOptions = {}) {
	const p = readParagraph(fragments, options);
	if (!(p.em > 0) || !Number.isFinite(p.em)) throw new RangeError('参考字号必须为正有限数');
	for (const value of Object.values(p.params).flat()) {
		if (typeof value === 'number' && (!Number.isFinite(value) || value < 0))
			throw new RangeError('排版参数须为非负有限数');
	}
	return { [data]: { paragraph: p, geometry: p.sections.map((a) => new Geometry(a, p)) } };
}
export type PreparedParagraph = ReturnType<typeof prepareParagraph>;

interface Tail {
	violation: number;
	rank: number;
	cost: Float64Array;
}
/** 原有换行是必经断点；后缀接到下一物理行对应的版心和前行松紧状态。 */
function solveSection(
	g: Geometry,
	widths: readonly number[],
	target: number,
	scale: number,
	suffix: readonly Tail[] | undefined,
	emergency: boolean,
) {
	const { a, p } = g,
		n = a.text.length,
		q = p.params,
		balanced = target >= 0;
	const edges = emergency ? emergencyEdges(g, widths) : undefined;
	const extra = new Set<number>();
	if (edges) for (const row of edges) for (const e of row.values()) extra.add(e);
	const points = extra.size ? [...g.points, ...extra].sort((a, b) => a - b) : g.points;
	const indices = extra.size ? new Map(points.map((at, i) => [at, i])) : undefined;
	const previousRegular: number[] = [],
		nextRegular: number[] = [];
	if (indices) {
		let left = 0,
			right = points.length - 1;
		for (let i = 0; i < points.length; i++) {
			if (g.penalties[points[i]!]! < 4) left = i;
			previousRegular[i] = left;
			const j = points.length - 1 - i;
			if (g.penalties[points[j]!]! < 4) right = j;
			nextRegular[j] = right;
		}
	}
	const tails: Tail[] = [];
	const count = points.length,
		phases = widths.length;
	const paths: Int32Array[] = [],
		fitness: Uint8Array[] = [];
	let futureCost: Float64Array | undefined,
		futureRank: Float64Array | undefined,
		futureViolation: Float64Array | undefined;
	const out = new Evaluation();
	for (let phase = phases - 1; phase >= 0; phase--) {
		const w = widths[phase]!,
			cost = new Float64Array(count * 3).fill(Infinity),
			rank = new Float64Array(balanced ? count : 0),
			violation = new Float64Array(count);
		const nextCost = futureCost ?? cost,
			nextRank = futureRank ?? rank,
			nextViolation = futureViolation ?? violation;
		const path = new Int32Array(count * 3),
			fit = new Uint8Array(count * 3);
		paths[phase] = path;
		fitness[phase] = fit;
		const tail = suffix?.[phase];
		if (balanced) rank[count - 1] = tail?.rank ?? 0;
		if (tail) cost.set(tail.cost, (count - 1) * 3);
		else cost.fill(0, (count - 1) * 3);
		violation[count - 1] = tail?.violation ?? 0;
		const cheapest = new Int32Array(count);
		let front = 0,
			back = 0,
			hi = count - 1;
		for (let i = count - 2; i >= 0; i--) {
			const s = points[i]!,
				base = i * 3;
			while (hi > i + 1 && g.min[points[hi]!]! - g.min[s]! > w + q.tolerance) hi--;
			// 窗口左右端都只向左移动。单调队列给出所有可达后缀的代价下界。
			// 前行中性时没有跳变罚分，因此它也是三种松紧状态共同的下界。
			while (front < back && cheapest[front]! > hi) front++;
			const entering = (i + 1) * 3;
			while (front < back && nextCost[cheapest[back - 1]! * 3]! >= nextCost[entering]!) back--;
			cheapest[back++] = i + 1;
			const tailFloor = nextCost[cheapest[front]! * 3]!;
			const split = edges?.[phase]?.get(s);
			const greedy = split === undefined ? undefined : indices!.get(split);
			const first = greedy ?? (indices ? nextRegular[i + 1]! : i + 1);
			const last = greedy ?? Math.max(first, indices ? previousRegular[hi]! : hi);
			let bestViolation = Infinity,
				bestRank = Infinity;
			for (let j = last; j >= first; j = indices ? previousRegular[j - 1]! : j - 1) {
				const e = points[j]!;
				// 后退只会降低自然宽度的上界并减少可分份数；加上后缀下界仍超价才剪枝。
				if (!balanced && e < n && !g.hasShaping && bestViolation === 0) {
					const slack = w - (g.upper[e]! - g.upper[s]!);
					if (
						slack > 0 &&
						q.lineCost +
							tailFloor +
							q.stretch * (slack / (Math.max(1, g.slots[e]! - g.slots[s]!) * p.em)) ** 3 >
							Math.max(cost[base]!, cost[base + 1]!, cost[base + 2]!)
					)
						break;
				}
				evaluate(g, s, e, w, target, out);
				if (out.overflow && j !== first) continue;
				const next = j * 3 + out.fitness;
				// 依次最少溢出、紧急断点；均衡时再最少行数、孤字行数，最后比较美观代价。
				const v = nextViolation[j]! + (out.overflow ? scale : 0) + Number(greedy !== undefined);
				const r = balanced ? nextRank[j]! + scale + Number(out.orphan) : 0;
				if (v > bestViolation || (v === bestViolation && r > bestRank)) continue;
				const better = v < bestViolation || r < bestRank;
				bestViolation = v;
				bestRank = r;
				const c = nextCost[next]! + out.cost;
				for (let prev = 0; prev < 3; prev++) {
					const index = base + prev,
						sum = c + (prev * out.fitness === 2 ? q.jump : 0);
					if (better || sum < cost[index]!) {
						cost[index] = sum;
						path[index] = j;
						fit[index] = out.fitness;
					}
				}
			}
			violation[i] = bestViolation;
			if (balanced) rank[i] = bestRank;
		}
		tails[phase] = { cost: cost.slice(0, 3), rank: rank[0] ?? 0, violation: violation[0]! };
		futureViolation = violation;
		futureCost = cost;
		futureRank = rank;
	}
	return { points, paths, fitness, tails };
}

function solve(
	geometry: readonly Geometry[],
	widths: readonly number[],
	target: number,
	scale: number,
	emergency: boolean,
) {
	const sections: ReturnType<typeof solveSection>[] = [];
	for (let i = geometry.length - 1; i >= 0; i--)
		sections[i] = solveSection(
			geometry[i]!,
			widths,
			target,
			scale,
			sections[i + 1]?.tails,
			emergency,
		);
	return sections;
}

/** widths 必须非空，每项均为非负有限数，否则抛出 RangeError。适配层应在调用前过滤非法行宽。 */
export function planParagraph(prepared: PreparedParagraph, options: LayoutOptions): Plan {
	const { paragraph: p, geometry } = prepared[data],
		lines: Line[] = [];
	const widths = typeof options.widths === 'number' ? [options.widths] : [...options.widths];
	if (!widths.length || widths.some((w) => !Number.isFinite(w) || w < 0))
		throw new RangeError('行宽须为非负有限数');
	while (widths.length > 1 && widths.at(-1) === widths.at(-2)) widths.pop();
	const scale = 1 + geometry.reduce((sum, g) => sum + g.a.text.length, 0);
	const balanced = options.mode === 'balance';
	let target = balanced ? 0 : -1;
	let sections = solve(geometry, widths, target, scale, false);
	const emergency = sections[0]!.tails[0]!.violation > 0;
	if (emergency) sections = solve(geometry, widths, target, scale, true);
	if (balanced) {
		const minimum = Math.floor(sections[0]!.tails[0]!.rank / scale);
		target = geometry.reduce((sum, g) => sum + g.natural[g.a.text.length]!, 0) / minimum;
		sections = solve(geometry, widths, target, scale, emergency);
	}
	let prev = 0;
	for (const [section, g] of geometry.entries()) {
		const { points, paths, fitness } = sections[section]!;
		let i = 0;
		while (i < points.length - 1) {
			const phase = Math.min(lines.length, widths.length - 1),
				index = i * 3 + prev;
			const j = paths[phase]![index]!;
			if (j <= i) throw new Error('断行路径不连续');
			const s = points[i]!;
			const line = materialize(g, s, points[j]!, widths[phase]!, target, prev);
			const preceding = lines.at(-1);
			if (
				preceding?.break === 'soft' &&
				preceding.slack + p.params.tolerance >= line.used + g.original[s]!
			)
				preceding.break = 'forced';
			lines.push(line);
			prev = fitness[phase]![index]!;
			i = j;
		}
	}
	let cost = 0,
		sum = 0,
		squared = 0,
		samples = 0;
	const quality: Plan['quality'] = {
		tightnessDeviation: 0,
		maxPerSlot: 0,
		tierLines: [0, 0, 0, 0],
		tierSites: [0, 0, 0, 0],
		orphans: 0,
	};
	for (const line of lines) {
		cost += Object.values(line.costs).reduce((a, b) => a + b, 0);
		if (line.orphan) quality.orphans++;
		for (const a of line.adjustments) if (a.tier && a.delta < 0) quality.tierSites[a.tier - 1]!++;
		if (line.break === 'forced') line.perSlot = 0;
		quality.maxPerSlot = Math.max(quality.maxPerSlot, line.perSlot);
		for (let t = 0; t < 4; t++) if (line.compression[t]! > 0) quality.tierLines[t]!++;
		if (line.break === 'soft' || line.compression.some((v) => v > 0)) {
			const density = (line.used - line.natural) / Math.max(1, line.slots) + line.perSlot;
			sum += density;
			squared += density * density;
			samples++;
		}
	}
	if (samples)
		quality.tightnessDeviation = Math.sqrt(Math.max(0, squared / samples - (sum / samples) ** 2));
	return { fragments: p.fragments, lines, cost, quality };
}
/** 一次完成准备与规划。行宽非法时与 planParagraph 一样抛出 RangeError。 */
export function typeset(
	fragments: readonly Fragment[],
	options: PrepareOptions & LayoutOptions,
): Plan {
	return planParagraph(prepareParagraph(fragments, options), options);
}
