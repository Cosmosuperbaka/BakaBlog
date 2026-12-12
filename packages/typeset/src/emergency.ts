/** biome-ignore-all lint/style/noNonNullAssertion: 候选下标只取自本区间。 */
import { Evaluation, evaluate, type Geometry } from './line.ts';
import { joined, K } from './prepare.ts';

/** 仅在普通断法确实溢出时调用。每个起点、行宽阶段只保留一个贪心后继。 */
export function emergencyEdges(g: Geometry, widths: readonly number[]) {
	const edges = widths.map(() => new Map<number, number>());
	const out = new Evaluation();
	const fits = (s: number, e: number, w: number) => {
		evaluate(g, s, e, w, -1, out);
		return !out.overflow;
	};
	// 只测逐步加倍的前缀，再在最后一段二分。窄行不会反复测量很长的剩余后缀。
	function longest(s: number, cuts: number[], w: number) {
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
			if (high === cuts.length - 1) return cuts[high]!;
			low = high + 1;
			high = Math.min(first + step, cuts.length - 1);
			step *= 2;
		}
		while (low < high) {
			const mid = (low + high) >>> 1;
			if (fits(s, cuts[mid]!, w)) low = mid + 1;
			else high = mid;
		}
		return cuts[Math.max(first, low - 1)]!;
	}
	let start = 0;
	let hasEmergency = false;
	for (let end = 1; end <= g.a.text.length; end++) {
		const penalty = g.penalties[end]!;
		if (penalty === 4) hasEmergency = true;
		if (penalty >= 4) continue;
		if (hasEmergency) {
			const choices = new Map<number, number[]>();
			const cutsAt = (w: number) => {
				const cached = choices.get(w);
				if (cached) return cached;
				const cuts: number[] = [];
				for (let i = start; i < end; ) {
					let j = i + 1;
					if (g.a.kind[i] === K.word) {
						while (j < end && g.a.kind[j] === K.word && joined(g.a, j)) j++;
						// 分隔符之间的词段能独占一行时，就算旁边粘着超宽原子也保住整词。
						if (j > i + 1 && !fits(i, j, w)) {
							for (let k = i + 1; k < j; k++) if (g.penalties[k] === 4) cuts.push(k);
						}
					}
					i = j;
				}
				cuts.push(end);
				choices.set(w, cuts);
				return cuts;
			};
			for (let initial = 0; initial < widths.length; initial++) {
				if (fits(start, end, widths[initial]!)) continue;
				let s = start,
					phase = initial;
				while (s < end && !edges[phase]!.has(s)) {
					const e = longest(s, cutsAt(widths[phase]!), widths[phase]!);
					if (e === end) break;
					edges[phase]!.set(s, e);
					s = e;
					phase = Math.min(phase + 1, widths.length - 1);
				}
			}
		}
		start = end;
		hasEmergency = false;
	}
	return edges;
}
