/** 逐行比较的一段：same 两边相同，del 只在旧版，add 只在新版。 */
export interface DiffLine {
	kind: 'same' | 'del' | 'add';
	text: string;
	/** 在旧版、新版里的行号，从 1 起；这一侧没有就是 null。 */
	old: number | null;
	new: number | null;
}

/** 超过这么多格子就不做逐行对齐，中间整段算删了又加，免得长文卡住界面。 */
const LIMIT = 4_000_000;

/** 逐行比较两段文字。先剥掉相同的开头与结尾，中间用最长公共子序列对齐。 */
export function diffLines(before: string, after: string): DiffLine[] {
	const a = before.split('\n');
	const b = after.split('\n');
	let start = 0;
	while (start < a.length && start < b.length && a[start] === b[start]) start++;
	let endA = a.length;
	let endB = b.length;
	while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
		endA--;
		endB--;
	}
	const out: DiffLine[] = [];
	for (let i = 0; i < start; i++)
		out.push({ kind: 'same', text: a[i] ?? '', old: i + 1, new: i + 1 });
	const midA = a.slice(start, endA);
	const midB = b.slice(start, endB);
	const n = midA.length;
	const m = midB.length;
	if (n * m > LIMIT) {
		for (const [i, text] of midA.entries())
			out.push({ kind: 'del', text, old: start + i + 1, new: null });
		for (const [j, text] of midB.entries())
			out.push({ kind: 'add', text, old: null, new: start + j + 1 });
	} else {
		// table[i][j]：midA[i..] 与 midB[j..] 的最长公共子序列长度。
		const width = m + 1;
		const table = new Uint32Array((n + 1) * width);
		for (let i = n - 1; i >= 0; i--)
			for (let j = m - 1; j >= 0; j--)
				table[i * width + j] =
					midA[i] === midB[j]
						? (table[(i + 1) * width + j + 1] ?? 0) + 1
						: Math.max(table[(i + 1) * width + j] ?? 0, table[i * width + j + 1] ?? 0);
		let i = 0;
		let j = 0;
		while (i < n || j < m) {
			if (i < n && j < m && midA[i] === midB[j]) {
				out.push({ kind: 'same', text: midA[i] ?? '', old: start + i + 1, new: start + j + 1 });
				i++;
				j++;
			} else if (
				i < n &&
				(j === m || (table[(i + 1) * width + j] ?? 0) >= (table[i * width + j + 1] ?? 0))
			) {
				// 同样长时先删后加，读起来是「原来这样，改成那样」。
				out.push({ kind: 'del', text: midA[i] ?? '', old: start + i + 1, new: null });
				i++;
			} else {
				out.push({ kind: 'add', text: midB[j] ?? '', old: null, new: start + j + 1 });
				j++;
			}
		}
	}
	for (let k = 0; k < a.length - endA; k++)
		out.push({
			kind: 'same',
			text: a[endA + k] ?? '',
			old: endA + k + 1,
			new: endB + k + 1,
		});
	return out;
}

/** 把长段的相同行折起来，只留改动前后各 context 行。 */
export type DiffChunk = DiffLine | { kind: 'fold'; count: number };
export function foldSame(lines: readonly DiffLine[], context = 3): DiffChunk[] {
	const out: DiffChunk[] = [];
	const changed = lines.map((line) => line.kind !== 'same');
	const near = (index: number) => {
		for (
			let k = Math.max(0, index - context);
			k <= Math.min(lines.length - 1, index + context);
			k++
		)
			if (changed[k]) return true;
		return false;
	};
	let folded = 0;
	lines.forEach((line, index) => {
		if (line.kind === 'same' && !near(index)) {
			folded++;
			return;
		}
		if (folded) out.push({ kind: 'fold', count: folded });
		folded = 0;
		out.push(line);
	});
	if (folded) out.push({ kind: 'fold', count: folded });
	return out;
}
