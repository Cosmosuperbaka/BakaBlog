/**
 * 列表的缩进与有序列表的重编号。只看行首的文字，不依赖语法树，所以在一万字的正文里也很便宜。
 */
import { insertNewlineContinueMarkupCommand } from '@codemirror/lang-markdown';
import {
	ChangeSet,
	type ChangeSpec,
	EditorSelection,
	type EditorState,
	type StateCommand,
	type Text,
	type Transaction,
	type TransactionSpec,
} from '@codemirror/state';

export interface ListLine {
	/** 引用前缀，例如 `> `；嵌在引用里的列表只和同一引用里的行比较。 */
	quote: string;
	indent: number;
	/** 标记本身：`-`、`*`、`+`，或 `3.`、`3)`。 */
	marker: string;
	ordered: boolean;
	number: number;
	/** 从行首到正文开头的宽度（含引用、缩进、标记与空格、任务框）。 */
	contentStart: number;
	/** 标记加上后面空格的宽度：子项要缩进到这里才算嵌套。 */
	markerWidth: number;
}

const ITEM = /^((?:[ \t]*>[ \t]?)*)([ \t]*)([-*+]|(\d{1,9})([.)]))([ \t]+|$)(\[[ xX]\][ \t]+)?/;

const width = (s: string) => s.replace(/\t/g, '    ').length;

export function parseListLine(text: string): ListLine | null {
	const m = ITEM.exec(text);
	if (!m) return null;
	const [whole, quote = '', indent = '', marker = '', digits, , space = ''] = m;
	// `---` 这类分隔线与 `-` 之后没空格的情况不算列表。
	if (!digits && space === '' && whole.length < text.length) return null;
	return {
		quote,
		indent: width(indent),
		marker,
		ordered: digits !== undefined,
		number: digits ? Number(digits) : 0,
		contentStart: whole.length,
		markerWidth: marker.length + Math.max(1, width(space)),
	};
}

function leading(text: string) {
	const m = /^((?:[ \t]*>[ \t]?)*)([ \t]*)/.exec(text) as RegExpExecArray;
	return {
		quote: m[1] as string,
		indent: width(m[2] as string),
		blank: m[0].length === text.length,
	};
}

/** 同一张列表里，从 `index` 这一项往上找到第一项，再往下数出全部同级项的行号（从 1 起）。 */
export function siblingRun(doc: Text, lineNo: number): number[] {
	const item = parseListLine(doc.line(lineNo).text);
	if (!item) return [];
	const same = (n: number) => {
		const other = parseListLine(doc.line(n).text);
		return other && other.quote === item.quote && other.indent === item.indent ? other : null;
	};
	// 介于两个同级项之间的行：空行、更深的缩进（子项或续行）都不打断列表。
	const passes = (n: number) => {
		const text = doc.line(n).text;
		const lead = leading(text);
		if (lead.quote !== item.quote) return false;
		return lead.blank || lead.indent > item.indent;
	};
	let first = lineNo;
	for (let n = lineNo - 1; n >= 1; n--) {
		if (same(n)) first = n;
		else if (!passes(n)) break;
	}
	const run: number[] = [];
	for (let n = first; n <= doc.lines; n++) {
		const other = same(n);
		if (other) {
			if (other.ordered !== item.ordered) break;
			run.push(n);
		} else if (!passes(n)) break;
	}
	return run;
}

/** 把一组同级的有序项按第一项的编号依次排下去，返回需要的改动。 */
export function renumberRun(doc: Text, run: readonly number[]): ChangeSpec[] {
	const changes: ChangeSpec[] = [];
	const first = run[0];
	if (first === undefined) return changes;
	const head = parseListLine(doc.line(first).text);
	if (!head?.ordered) return changes;
	let n = head.number;
	for (const lineNo of run) {
		const line = doc.line(lineNo);
		const item = parseListLine(line.text) as ListLine;
		const at = line.from + item.quote.length + leadingSpace(line.text, item.quote.length);
		const digits = String(item.number);
		if (item.number !== n) changes.push({ from: at, to: at + digits.length, insert: String(n) });
		n++;
	}
	return changes;
}

function leadingSpace(text: string, from: number) {
	let i = from;
	while (text[i] === ' ' || text[i] === '\t') i++;
	return i - from;
}

/** 改动波及的行附近有有序列表时，给出重编号的改动（行号按改动后的文档）。 */
export function renumberAround(doc: Text, lines: Iterable<number>): ChangeSpec[] {
	const seen = new Set<number>();
	const changes: ChangeSpec[] = [];
	for (const lineNo of lines) {
		if (lineNo < 1 || lineNo > doc.lines || seen.has(lineNo)) continue;
		const item = parseListLine(doc.line(lineNo).text);
		if (!item?.ordered) continue;
		const run = siblingRun(doc, lineNo);
		for (const n of run) seen.add(n);
		changes.push(...renumberRun(doc, run));
	}
	return changes;
}

/**
 * 换行、删行、缩进这类改变列表结构的输入之后，顺手把受影响的有序列表重排编号，
 * 与原输入合成一步，撤销时一起撤销。只在插入或删掉了换行时介入，免得改编号时被改回去。
 */
export function renumberFilter(tr: Transaction): TransactionSpec | readonly TransactionSpec[] {
	if (
		!tr.docChanged ||
		!(tr.isUserEvent('input') || tr.isUserEvent('delete') || tr.isUserEvent('move'))
	)
		return tr;
	let structural = false;
	const touched: number[] = [];
	const doc = tr.newDoc;
	tr.changes.iterChanges((fromA, toA, fromB, toB, inserted) => {
		if (
			inserted.lines > 1 ||
			tr.startState.doc.lineAt(fromA).number !== tr.startState.doc.lineAt(toA).number
		)
			structural = true;
		const a = doc.lineAt(fromB).number;
		const b = doc.lineAt(toB).number;
		for (let n = Math.max(1, a - 1); n <= Math.min(doc.lines, b + 1); n++) touched.push(n);
	});
	if (!structural) return tr;
	const changes = renumberAround(doc, touched);
	if (!changes.length) return tr;
	return [tr, { changes, sequential: true }];
}

/** 这一项的子孙：紧跟其后、缩进更深的行（中间的空行也算，只要后面还有更深的行）。 */
function descendants(doc: Text, lineNo: number, item: ListLine): number[] {
	const out: number[] = [];
	let pendingBlank: number[] = [];
	for (let n = lineNo + 1; n <= doc.lines; n++) {
		const lead = leading(doc.line(n).text);
		if (lead.quote !== item.quote) break;
		if (lead.blank) {
			pendingBlank.push(n);
			continue;
		}
		if (lead.indent <= item.indent) break;
		out.push(...pendingBlank, n);
		pendingBlank = [];
	}
	return out;
}

function reindent(doc: Text, lineNo: number, quoteLen: number, delta: number): ChangeSpec | null {
	const line = doc.line(lineNo);
	const space = leadingSpace(line.text, quoteLen);
	const current = width(line.text.slice(quoteLen, quoteLen + space));
	if (line.text.length === quoteLen + space && line.text.trim() === '') return null;
	const next = Math.max(0, current + delta);
	if (next === current) return null;
	return {
		from: line.from + quoteLen,
		to: line.from + quoteLen + space,
		insert: ' '.repeat(next),
	};
}

function selectedItemLines(state: EditorState): number[] {
	const lines = new Set<number>();
	for (const range of state.selection.ranges) {
		const a = state.doc.lineAt(range.from).number;
		const b = state.doc.lineAt(range.to).number;
		for (let n = a; n <= b; n++) if (parseListLine(state.doc.line(n).text)) lines.add(n);
	}
	return [...lines].sort((x, y) => x - y);
}

/** 光标或选区里有没有列表项。 */
export function inList(state: EditorState): boolean {
	return selectedItemLines(state).length > 0;
}

function shiftItems(state: EditorState, dir: 1 | -1): TransactionSpec | null {
	const doc = state.doc;
	const items = selectedItemLines(state);
	if (!items.length) return null;
	const changes: ChangeSpec[] = [];
	const moved = new Set<number>();
	const renumberLines: number[] = [];
	for (const lineNo of items) {
		if (moved.has(lineNo)) continue;
		const item = parseListLine(doc.line(lineNo).text) as ListLine;
		let target: number | null = null;
		let makeFirst = false;
		if (dir === 1) {
			// 上一个同级项决定嵌套的深度：缩进到它的正文开头。
			const run = siblingRun(doc, lineNo);
			const prev = run[run.indexOf(lineNo) - 1];
			if (prev === undefined) continue;
			const sibling = parseListLine(doc.line(prev).text) as ListLine;
			target = sibling.indent + sibling.markerWidth;
			makeFirst = !descendants(doc, prev, sibling).some((n) => {
				const child = parseListLine(doc.line(n).text);
				return child && child.indent === target;
			});
		} else {
			for (let n = lineNo - 1; n >= 1; n--) {
				const lead = leading(doc.line(n).text);
				if (lead.quote !== item.quote) break;
				if (lead.blank) continue;
				const parent = parseListLine(doc.line(n).text);
				if (parent && parent.indent < item.indent) {
					target = parent.indent;
					break;
				}
				if (lead.indent < item.indent && !parent) break;
			}
			if (target === null) continue;
		}
		const delta = target - item.indent;
		for (const n of [lineNo, ...descendants(doc, lineNo, item)]) {
			if (moved.has(n)) continue;
			moved.add(n);
			const change = reindent(doc, n, item.quote.length, delta);
			if (change) changes.push(change);
		}
		if (item.ordered && makeFirst && item.number !== 1) {
			const line = doc.line(lineNo);
			const at = line.from + item.quote.length + leadingSpace(line.text, item.quote.length);
			changes.push({ from: at, to: at + String(item.number).length, insert: '1' });
		}
		renumberLines.push(lineNo);
	}
	if (!changes.length) return { selection: state.selection };
	const changeSet = state.changes(changes);
	const newDoc = changeSet.apply(doc);
	// 原来的同级（含移走后剩下的）和新的同级都要重排。
	const affected = renumberLines.flatMap((n) => [n - 1, n, n + 1]);
	const renumber = renumberAround(newDoc, affected);
	const follow = changeSet.compose(ChangeSet.of(renumber, newDoc.length));
	return {
		changes: follow,
		selection: state.selection.map(follow, 1),
		userEvent: dir === 1 ? 'input.indent' : 'delete.dedent',
	};
}

export const indentListItem: StateCommand = ({ state, dispatch }) => {
	const spec = shiftItems(state, 1);
	if (!spec) return false;
	dispatch(state.update(spec));
	return true;
};

export const outdentListItem: StateCommand = ({ state, dispatch }) => {
	const spec = shiftItems(state, -1);
	if (!spec) return false;
	dispatch(state.update(spec));
	return true;
};

const continueMarkup = insertNewlineContinueMarkupCommand({ nonTightLists: false });

/**
 * 回车：延续列表、任务列表与引用（交给 lang-markdown）。
 * 空项上回车时它只删掉标记，接着写的字会成为上一项的懒惰续行；这里改成退出时空出一行，
 * 嵌套的空项则先退回上一级。
 */
export const enterMarkup: StateCommand = (target) => {
	const { state, dispatch } = target;
	const main = state.selection.main;
	if (state.selection.ranges.length === 1 && main.empty) {
		const line = state.doc.lineAt(main.head);
		const item = parseListLine(line.text);
		const emptyItem =
			item && line.text.slice(item.contentStart).trim() === '' && main.head === line.to;
		const emptyQuote =
			!item && /^(?:[ \t]*>[ \t]?)+[ \t]*$/.test(line.text) && main.head === line.to;
		if (emptyItem && item.indent > 0 && !item.quote) return outdentListItem(target);
		if ((emptyItem && !item.quote) || emptyQuote) {
			const prev = line.number > 1 ? state.doc.line(line.number - 1).text : '';
			const gap = prev.trim() === '' ? '' : '\n';
			dispatch(
				state.update({
					changes: { from: line.from, to: line.to, insert: gap },
					selection: EditorSelection.cursor(line.from + gap.length),
					scrollIntoView: true,
					userEvent: 'input',
				}),
			);
			return true;
		}
	}
	return continueMarkup(target);
};
