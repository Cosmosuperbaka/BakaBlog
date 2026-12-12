/**
 * 滚动同步的行号映射。预览里带 data-line 的块给出「源码第几行在预览的多高处」，
 * 两个锚点之间按比例插值；编辑区那一侧用 CodeMirror 自己的行高信息，同样可以取到小数行。
 */

export interface Anchor {
	line: number;
	top: number;
}

/**
 * 整理锚点：同一行只留最上面的一个，再按行号顺序取「高度不下降」的最长子序列。
 * 嵌套块、旁注、集中排在文末的脚注这类锚点行号和位置对不上，贪心地逐个比较会让一个早出现的
 * 离群点挡掉后面一大片正常锚点，取最长子序列才能只丢掉离群点。最后补上首尾两个端点，
 * 插值才覆盖得到全文。
 */
export function normalizeAnchors(
	raw: readonly Anchor[],
	lastLine: number,
	height: number,
): Anchor[] {
	const byLine = new Map<number, number>();
	for (const a of raw) {
		if (a.line < 1) continue;
		const top = Math.max(0, a.top);
		const seen = byLine.get(a.line);
		if (seen === undefined || top < seen) byLine.set(a.line, top);
	}
	const sorted = [...byLine].map(([line, top]) => ({ line, top })).sort((a, b) => a.line - b.line);
	const kept = longestRising(sorted);
	// 第一行总是对齐到顶端：两边都滚到最上面时应当一起在最上面，不因为预览的上边距错开。
	const out: Anchor[] = [{ line: 1, top: 0 }, ...kept.filter((a) => a.line > 1)];
	const tail = out[out.length - 1] as Anchor;
	const end = Math.max(lastLine + 1, tail.line + 1);
	out.push({ line: end, top: Math.max(height, tail.top) });
	return out;
}

/** 按 top 不下降的最长子序列（耐心排序法，O(n log n)）。 */
function longestRising(list: readonly Anchor[]): Anchor[] {
	const tails: number[] = [];
	const prev = new Array<number>(list.length).fill(-1);
	for (let i = 0; i < list.length; i++) {
		const top = (list[i] as Anchor).top;
		let lo = 0;
		let hi = tails.length;
		while (lo < hi) {
			const mid = (lo + hi) >> 1;
			if ((list[tails[mid] as number] as Anchor).top <= top) lo = mid + 1;
			else hi = mid;
		}
		if (lo > 0) prev[i] = tails[lo - 1] as number;
		tails[lo] = i;
	}
	const out: Anchor[] = [];
	for (
		let i = tails.length ? (tails[tails.length - 1] as number) : -1;
		i >= 0;
		i = prev[i] as number
	) {
		out.push(list[i] as Anchor);
	}
	return out.reverse();
}

function segment(anchors: readonly Anchor[], pick: (a: Anchor) => number, value: number) {
	let lo = 0;
	let hi = anchors.length - 1;
	while (hi - lo > 1) {
		const mid = (lo + hi) >> 1;
		if (pick(anchors[mid] as Anchor) <= value) lo = mid;
		else hi = mid;
	}
	return [anchors[lo] as Anchor, anchors[hi] as Anchor] as const;
}

/** 源码的（小数）行号对应预览里的高度。 */
export function lineToOffset(anchors: readonly Anchor[], line: number): number {
	if (anchors.length < 2) return 0;
	const [a, b] = segment(anchors, (x) => x.line, line);
	if (line <= a.line) return a.top;
	if (line >= b.line) return b.top;
	return a.top + ((line - a.line) / (b.line - a.line)) * (b.top - a.top);
}

/** 预览里的高度对应源码的（小数）行号。 */
export function offsetToLine(anchors: readonly Anchor[], offset: number): number {
	if (anchors.length < 2) return 1;
	const [a, b] = segment(anchors, (x) => x.top, offset);
	if (offset <= a.top) return a.line;
	if (offset >= b.top || b.top === a.top) return offset >= b.top ? b.line : a.line;
	return a.line + ((offset - a.top) / (b.top - a.top)) * (b.line - a.line);
}

/**
 * 跟随的一侧逐帧靠近目标，而不是一步跳到：拖动时连续的目标会被平滑成一条曲线。
 * 返回下一帧的位置，足够近时直接落到目标。
 */
export function approach(current: number, target: number, factor = 0.35): number {
	const next = current + (target - current) * factor;
	return Math.abs(target - next) < 0.5 ? target : next;
}
