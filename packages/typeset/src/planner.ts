/** biome-ignore-all lint/style/noNonNullAssertion: 列下标由同一次切分或已检查的区间给出。 */
import { type Edges, emergencyEdges, exhausted, greedySection } from './emergency.ts';
import { cube, Evaluation, evaluate, Geometry, materialize } from './line.ts';
import type { Fragment, LayoutOptions, Line, Plan, PrepareOptions } from './model.ts';
import { position, readParagraph } from './prepare.ts';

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

/** 只在浏览器不能均排时展开已选行的字缝。与评分共用份额，不重新分类或拆字素。 */
export function* stretchSlots(prepared: PreparedParagraph, plan: Plan) {
	const { paragraph: p, geometry } = prepared[data];
	let section = 0,
		start = 0;
	for (const line of plan.lines) {
		if (line.break === 'source' || line.break === 'end') {
			section++;
			start = 0;
			continue;
		}
		const { a, shares } = geometry[section]!;
		const limit = p.offsets[line.end.fragment]! + line.end.offset;
		const gap = line.perSlot;
		for (let i = start + 1; i < a.text.length; i++) {
			if (a.cut[i]! >= limit) {
				start = i;
				break;
			}
			if (!gap || !shares[i]) continue;
			const space = a.space[i]! >= 0;
			if (shares[i]! > Number(space))
				yield {
					start: position(p.offsets, a.at[i - 1]!),
					end: position(p.offsets, a.end[i - 1]!),
					gap,
				};
			if (space)
				yield {
					start: position(p.offsets, a.space[i]!),
					end: position(p.offsets, a.spaceEnd[i]!),
					gap,
				};
		}
	}
}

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
	edges?: Edges,
) {
	const { a, p } = g,
		n = a.text.length,
		q = p.params,
		balanced = target >= 0;
	const extra = new Set<number>();
	if (edges)
		for (const row of edges) for (const s of row.keys()) if (g.penalties[s] === 4) extra.add(s);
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
	const paths: Int32Array[] = [];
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
		const path = new Int32Array(count * 3);
		paths[phase] = path;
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
			const splits = edges?.[phase]?.get(s);
			// 别的阶段到达的词内断点不能从这里直测整个剩余后缀。
			if (indices && g.penalties[s] === 4 && !splits) continue;
			const first = indices ? nextRegular[i + 1]! : i + 1;
			const last = Math.max(first, indices ? previousRegular[hi]! : hi);
			// 词内候选在第一个普通断点之前，说明连这段也放不下。否则前文仍可单独成行。
			let k = splits?.length ?? 0;
			const mustSplit = !!k && splits![0]! < points[first]!;
			let bestViolation = Infinity,
				bestRank = Infinity;
			for (let j = mustSplit ? i : last; j >= first || k; ) {
				let candidate = j;
				if (k) candidate = indices!.get(splits![--k]!)!;
				else j = indices ? previousRegular[j - 1]! : j - 1;
				const e = points[candidate]!;
				// 后退只会降低自然宽度的上界并减少可分份数；加上后缀下界仍超价才剪枝。
				if (!balanced && e < n && !indices && bestViolation === 0) {
					const slack = w - (g.upper[e]! - g.upper[s]!);
					if (
						slack > 0 &&
						q.lineCost +
							tailFloor +
							q.stretch * cube(slack / (Math.max(1, g.slots[e]! - g.slots[s]!) * p.em)) >
							Math.max(cost[base]!, cost[base + 1]!, cost[base + 2]!)
					)
						break;
				}
				evaluate(g, s, e, w, target, out);
				if (out.overflow && candidate !== first && !mustSplit) continue;
				const next = candidate * 3 + out.fitness;
				// 依次最少溢出、紧急断点；均衡时再最少行数、孤字行数，最后比较美观代价。
				const v =
					nextViolation[candidate]! + (out.overflow ? scale : 0) + Number(g.penalties[e] === 4);
				const r = balanced ? nextRank[candidate]! + scale + Number(out.orphan) : 0;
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
						path[index] = candidate;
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
	return { points, paths, tails };
}

function solve(
	geometry: readonly Geometry[],
	widths: readonly number[],
	target: number,
	scale: number,
	edges?: Edges[],
) {
	const sections: ReturnType<typeof solveSection>[] = [];
	for (let i = geometry.length - 1; i >= 0; i--)
		sections[i] = solveSection(
			geometry[i]!,
			widths,
			target,
			scale,
			sections[i + 1]?.tails,
			edges?.[i],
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
	let sections = solve(geometry, widths, target, scale);
	const emergency = sections[0]!.tails[0]!.violation > 0;
	let edges: Edges[] | undefined, greedy: number[][] | undefined;
	if (emergency) {
		try {
			edges = geometry.map((g, i) => emergencyEdges(g, widths, i === 0));
			sections = solve(geometry, widths, target, scale, edges);
		} catch (error) {
			if (error !== exhausted) throw error;
			let line = 0;
			greedy = geometry.map((g) => {
				const path = greedySection(g, widths, line);
				line += path.length - 1;
				return path;
			});
		}
	}
	if (balanced) {
		const minimum =
			greedy?.reduce((n, path) => n + path.length - 1, 0) ??
			Math.floor(sections[0]!.tails[0]!.rank / scale);
		target = geometry.reduce((sum, g) => sum + g.natural[g.a.text.length]!, 0) / minimum;
		if (!greedy) sections = solve(geometry, widths, target, scale, edges);
	}
	let prev = 0;
	for (const [section, g] of geometry.entries()) {
		const { paths } = sections[section]!;
		const points = greedy?.[section] ?? sections[section]!.points;
		let i = 0;
		const evaluation = new Evaluation();
		while (i < points.length - 1) {
			const phase = Math.min(lines.length, widths.length - 1),
				index = i * 3 + prev;
			const j = greedy ? i + 1 : paths[phase]![index]!;
			if (j <= i) throw new Error('断行路径不连续');
			const s = points[i]!;
			const line = materialize(g, s, points[j]!, widths[phase]!, target, prev, evaluation);
			const preceding = lines.at(-1);
			if (
				preceding?.break === 'soft' &&
				preceding.slack + p.params.tolerance >= line.used + g.original[s]!
			)
				preceding.break = 'forced';
			lines.push(line);
			prev = evaluation.fitness;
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
