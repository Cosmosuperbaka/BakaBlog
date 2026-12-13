/** biome-ignore-all lint/style/noNonNullAssertion: 列下标由同一次切分或已检查的区间给出。 */
import type { Adjustment, Costs, Line, Tiers } from './model.ts';
import { K, type Paragraph, position, type Section } from './prepare.ts';
import { ASCII_NO_END, ASCII_NO_START, ASCII_POINT } from './punctuation.ts';

const tiers = (): Tiers => [0, 0, 0, 0];
export const cube = (value: number) => value * value * value;
const cjk = (k: number) => k >= K.han && k <= K.symbol;
const bracket = (k: number) => k >= K.open && k <= K.stop;
export const penaltyRules = ['', '数字接汉字', '破折省略避头', '分隔符', '紧急拆词'];
export class Geometry {
	readonly a: Section;
	readonly p: Paragraph;
	readonly natural: Float64Array;
	readonly slots: Int32Array;
	readonly caps: Float64Array[];
	readonly min: Float64Array;
	readonly upper: Float64Array;
	readonly joint: Float64Array;
	readonly shares: Uint8Array;
	readonly half: Float64Array;
	readonly tier: Uint8Array;
	readonly adjacent: Int8Array;
	readonly gap: Float64Array;
	readonly original: Float64Array;
	readonly gapCap: Float64Array;
	readonly mixed: Uint8Array;
	readonly penalties: Uint8Array;
	readonly points: number[] = [0];
	readonly hasShaping: boolean;
	readonly breakCost: Float64Array;
	readonly orphanAfter: number;
	constructor(a: Section, p: Paragraph) {
		this.a = a;
		this.p = p;
		const n = a.text.length,
			column = () => new Float64Array(n + 1);
		this.natural = column();
		this.caps = [column(), column(), column(), column()];
		this.min = column();
		this.upper = column();
		this.joint = column();
		this.slots = new Int32Array(n + 1);
		this.shares = new Uint8Array(n + 1);
		this.half = column();
		this.tier = new Uint8Array(n + 1);
		this.adjacent = new Int8Array(n + 1);
		this.gap = column();
		this.original = column();
		this.gapCap = column();
		this.mixed = new Uint8Array(n + 1);
		this.penalties = new Uint8Array(n + 1);
		this.hasShaping = a.shaped.length > 0;
		const params = p.params;
		// 末行起点越过倒数第二个非标点字素（原子盒也算一份内容）即为孤字。
		let at = n,
			content = 0;
		while (at > 0 && content < 2) {
			at--;
			const k = a.kind[at]!;
			if ((k < K.open || k > K.connector) && !/^\p{P}/u.test(a.text[at]!)) content++;
		}
		this.orphanAfter = content === 2 ? at : -1;
		this.breakCost = column();
		const prices = [0, params.digitHan, params.dashStart, params.separatorBreak, params.emergency];
		for (let i = 0; i < n; i++) {
			const k = a.kind[i]!,
				prev = a.kind[i - 1]!,
				style = a.style[i],
				left = a.style[i - 1];
			const size = style?.size ?? p.em,
				spaceStyle = a.spaceStyle[i];
			const clear =
				i > 0 && !a.leftBarrier[i] && !a.rightBarrier[i - 1] && !style?.code && !left?.code;
			this.penalties[i] = penaltyRules.indexOf(a.rule[i]!);
			if (i && this.penalties[i]! < 4) this.points.push(i);
			this.breakCost[i] =
				left?.code && this.penalties[i] === 3
					? params.codeBreak
					: (prices[this.penalties[i]!] ?? 0);
			if (
				!style?.code &&
				(bracket(k) || k === K.dot) &&
				(k !== K.stop || params.shrinkStops) &&
				Math.abs(a.width[i]! - size) <= params.tolerance
			) {
				this.half[i] = Math.min(size * 0.5, a.width[i]!) / (k === K.dot ? 2 : 1);
				this.tier[i] = k === K.pause ? 2 : k === K.stop ? 3 : 1;
			}
			let original = 0;
			if (i && spaceStyle) {
				original = p.metrics.table(' ', spaceStyle);
				if (Number.isNaN(original)) original = p.metrics.measure(' ', spaceStyle);
			}
			this.original[i] = original;
			let gap = original,
				capacity = 0;
			if (
				clear &&
				!spaceStyle?.code &&
				(((prev === K.han || prev === K.close) &&
					k === K.word &&
					a.wordLike[i] &&
					!ASCII_NO_START.includes(a.text[i]!)) ||
					((k === K.han || k === K.open) &&
						prev === K.word &&
						a.wordLike[i - 1] &&
						!ASCII_NO_END.includes(a.text[i - 1]!) &&
						!ASCII_POINT.includes(a.text[i - 1]!)))
			) {
				const em = k === K.word ? left!.size : size;
				this.mixed[i] = 1;
				gap = params.mixedGap * em;
				capacity = Math.max(0, gap - params.mixedMin * em);
			} else if (clear && spaceStyle && !spaceStyle.code && prev === K.word && k === K.word) {
				capacity = Math.max(0, gap - params.wordMin * spaceStyle.size);
			}
			this.gap[i] = gap;
			this.gapCap[i] = capacity;
			let discount = 0,
				taken = -1;
			if (clear && !spaceStyle && bracket(prev) && bracket(k)) {
				if (prev !== K.open && this.half[i - 1]) {
					taken = i - 1;
					this.adjacent[i] = -1;
				} else if (k === K.open && this.half[i]) {
					taken = i;
					this.adjacent[i] = 1;
				}
				if (taken >= 0) discount = this.half[taken]!;
			}
			this.joint[i] = gap - discount;
			// 一份属于前字之后；成对破折号和省略号的内部没有份额。
			this.shares[i] = params.allowStretch
				? Number(cjk(prev) && a.rule[i] !== '成对标点') + Number(i > 0 && !!spaceStyle)
				: 0;
			this.slots[i + 1] = this.slots[i]! + this.shares[i]!;
			const w = a.width[i]! + a.before[i]! + a.after[i]!;
			this.natural[i + 1] = this.natural[i]! + w + this.joint[i]!;
			const sides = k === K.dot ? 2 : 1;
			for (let t = 0; t < 4; t++) {
				const cap = this.caps[t]!;
				cap[i + 1] =
					cap[i]! +
					(t === 0 ? capacity : 0) +
					(this.tier[i] === t ? this.half[i]! * sides : 0) -
					(taken >= 0 && this.tier[taken] === t ? discount : 0);
			}
			// 普通候选只能包含完整词段，整段下界记在首字；紧急后继单独枚举，不受窗口限制。
			const run = a.shaped[i];
			const minimum = run ? (i === run.start ? run.unit * (run.end - i) : 0) : a.width[i]!;
			this.min[i + 1] =
				this.min[i]! + a.before[i]! + a.after[i]! + Math.max(0, minimum - this.half[i]! * sides);
			this.upper[i + 1] = this.upper[i]! + w + gap;
		}
		this.points.push(n);
	}
}
function correction(g: Geometry, s: number, e: number) {
	if (!g.hasShaping) return 0;
	let value = 0;
	const a = g.a,
		left = a.shaped[s],
		right = a.shaped[e - 1];
	if (left && s > left.start) {
		const stop = Math.min(e, left.end);
		value += left.measure(s, stop) - (stop - s) * left.unit;
	}
	if (right && e < right.end && !(left === right && s > right.start)) {
		const start = Math.max(s, right.start);
		value += right.measure(start, e) - (e - start) * right.unit;
	}
	return value;
}
export class Evaluation {
	natural = 0;
	used = 0;
	slack = 0;
	slots = 0;
	perSlot = 0;
	fitness = 0;
	overflow = 0;
	orphan = false;
	cost = 0;
	compression = tiers();
	weighted = 0;
	stretch = 0;
	balance = 0;
	breakpoint = 0;
	head = 0;
	tail = 0;
}
export function evaluate(
	g: Geometry,
	s: number,
	e: number,
	w: number,
	target: number,
	out: Evaluation,
) {
	const { a, p } = g,
		q = p.params,
		last = e === a.text.length,
		balanced = target >= 0;
	const end = e - 1,
		head = q.trimOpening && !a.leftBarrier[s] && a.kind[s] === K.open ? g.half[s]! : 0;
	const tail =
		!a.rightBarrier[end] && a.kind[end]! >= K.close && a.kind[end]! <= K.stop ? g.half[end]! : 0;
	out.head = head;
	out.tail = tail;
	const natural = g.natural[e]! - g.natural[s]! - g.joint[s]! - head - tail + correction(g, s, e);
	let need = Math.max(0, natural - w),
		weighted = 0;
	out.natural = natural;
	for (let t = 0; t < 4; t++) {
		let take = 0;
		if (need > 0) {
			const prefix = g.caps[t]!;
			let cap = prefix[e]! - prefix[s]! - (t === 0 ? g.gapCap[s]! : 0);
			const adj = g.adjacent[s]!;
			if (adj) {
				const at = adj < 0 ? s - 1 : s;
				if (g.tier[at] === t) cap += g.half[at]!;
			}
			if (g.tier[s] === t && a.kind[s] === K.open && !a.leftBarrier[s]) cap -= g.half[s]!;
			if (g.tier[end] === t) cap -= tail;
			take = Math.max(0, Math.min(need, cap));
			need -= take;
			weighted += take * q.compression[t]!;
		}
		out.compression[t] = take;
	}
	out.weighted = weighted / p.em;
	out.used = Math.min(natural, w) + need;
	out.overflow = need > q.tolerance ? need : 0;
	out.slack = Math.max(0, w - natural);
	out.slots = g.slots[e]! - g.slots[s]! - g.shares[s]!;
	out.perSlot = !balanced && !last && out.slots ? out.slack / out.slots : 0;
	// 没有可分配位置的短行仍有右侧缺口，按一个缺口计价。
	const looseness = !last && !balanced ? out.slack / (Math.max(1, out.slots) * p.em) : 0;
	out.fitness = natural > out.used ? 1 : looseness > 0 && looseness >= q.looseAt ? 2 : 0;
	out.stretch = q.stretch * cube(looseness);
	out.orphan = last && s > 0 && s > g.orphanAfter;
	out.breakpoint = g.breakCost[e]!;
	if (balanced && !last) {
		if (!bracket(a.kind[end]!) && !ASCII_POINT.includes(a.text[end]!))
			out.breakpoint += q.nonPunctuation;
		if (p.hints && !p.hints.has(a.cut[e]!) && !p.hints.has(a.end[end]!))
			out.breakpoint += q.insideWord;
	}
	out.balance = balanced ? q.balance * ((out.used - target) / p.em) ** 2 : 0;
	out.cost =
		q.lineCost +
		out.weighted +
		out.stretch +
		out.breakpoint +
		out.balance +
		(out.orphan ? q.orphan : 0);
}
type Site = {
	at: number;
	end: number;
	kind: Adjustment['kind'];
	side: Adjustment['side'];
	cap: number;
};
/** 求共享水位，每处收 min(自身上限, 水位)；只为最终选中的行展开。 */
function waterLevel(sites: Site[], amount: number) {
	let left = amount,
		count = sites.length;
	for (const cap of sites.map((s) => s.cap).sort((a, b) => a - b)) {
		if (left <= cap * count) break;
		left -= cap;
		count--;
	}
	return count ? left / count : Infinity;
}
export function materialize(
	g: Geometry,
	s: number,
	e: number,
	w: number,
	target: number,
	prev: number,
	out = new Evaluation(),
): Line {
	evaluate(g, s, e, w, target, out);
	const { a, p } = g,
		changes: Adjustment[] = [],
		sites: Site[][] = [[], [], [], []],
		rules = new Set<string>();
	const locate = (n: number) => position(p.offsets, n);
	function change(
		at: number,
		end: number,
		kind: Adjustment['kind'],
		side: Adjustment['side'],
		delta: number,
		reason: Adjustment['reason'],
		tier: Adjustment['tier'] = 0,
	) {
		changes.push({ start: locate(at), end: locate(end), kind, side, delta, reason, tier });
	}
	for (let i = s; i < e; i++) {
		const at = a.at[i]!,
			end = a.end[i]!,
			k = a.kind[i]!,
			h = g.half[i]!;
		if (a.full[i]) {
			const style = a.style[i]!,
				raw = p.metrics.table(a.text[i]!, style);
			change(
				at,
				end,
				'full-width',
				'right',
				style.size - (Number.isNaN(raw) ? p.metrics.measure(a.text[i]!, style) : raw),
				'context',
			);
		}
		const left = i > s && g.adjacent[i] === 1,
			right = i + 1 < e && g.adjacent[i + 1] === -1;
		const head = i === s && out.head > 0,
			tail = i === e - 1 && out.tail > 0;
		if (head || left) change(at, end, 'punctuation', 'left', -h, head ? 'line-start' : 'adjacent');
		if (tail || right) change(at, end, 'punctuation', 'right', -h, tail ? 'line-end' : 'adjacent');
		if (h && out.compression[g.tier[i]!]! > 0) {
			const row = sites[g.tier[i]!]!;
			if (
				(k === K.open || k === K.dot) &&
				!left &&
				!head &&
				!(i === s && k === K.open && !a.leftBarrier[s])
			)
				row.push({ at, end, kind: 'punctuation', side: 'left', cap: h });
			if (k !== K.open && !right && !tail)
				row.push({ at, end, kind: 'punctuation', side: 'right', cap: h });
		}
		if (i > s) {
			const existing = a.space[i]! >= 0,
				index = existing ? a.space[i]! : a.at[i - 1]!,
				stop = existing ? a.spaceEnd[i]! : a.end[i - 1]!;
			const kind = existing ? 'space' : 'insert';
			if (g.mixed[i]) change(index, stop, kind, 'right', g.gap[i]! - g.original[i]!, 'mixed');
			if (g.gapCap[i]! > 0 && out.compression[0] > 0)
				sites[0]!.push({
					at: index,
					end: stop,
					kind,
					side: 'right',
					cap: g.gapCap[i]!,
				});
			if (a.rule[i] && g.penalties[i] === 255) rules.add(a.rule[i]!);
		}
	}
	for (let t = 0; t < 4; t++) {
		const row = sites[t]!,
			level = waterLevel(row, out.compression[t]!);
		for (const site of row)
			change(
				site.at,
				site.end,
				site.kind,
				site.side,
				-Math.min(level, site.cap),
				'compression',
				(t + 1) as Adjustment['tier'],
			);
	}
	if (a.rule[e]) rules.add(a.rule[e]!);
	const costs: Costs = {
		base: p.params.lineCost,
		compression: out.weighted,
		stretch: out.stretch,
		breakpoint: out.breakpoint,
		jump: prev * out.fitness === 2 ? p.params.jump : 0,
		orphan: out.orphan ? p.params.orphan : 0,
		balance: out.balance,
	};
	return {
		start: locate(s ? a.cut[s]! : a.begin),
		end: locate(e === a.text.length ? a.limit : a.cut[e]!),
		break: e === a.text.length ? (a.hard ? 'source' : 'end') : target >= 0 ? 'forced' : 'soft',
		intrinsic: out.natural - changes.reduce((sum, a) => sum + (a.tier === 0 ? a.delta : 0), 0),
		natural: out.natural,
		available: w,
		used: out.used,
		compression: [...out.compression],
		slack: out.slack,
		slots: out.slots,
		perSlot: out.perSlot,
		overflow: out.overflow,
		orphan: out.orphan,
		costs,
		rules: [...rules],
		adjustments: changes,
	};
}
