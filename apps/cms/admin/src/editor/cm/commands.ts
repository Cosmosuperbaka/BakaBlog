/**
 * 编辑命令。都写成 StateCommand，只读写状态、不碰 DOM，单元测试直接用 EditorState 驱动。
 */
import { syntaxTree } from '@codemirror/language';
import {
	ChangeSet,
	type ChangeSpec,
	EditorSelection,
	type EditorState,
	type SelectionRange,
	type StateCommand,
	type Transaction,
	type TransactionSpec,
} from '@codemirror/state';
import { destination } from '../escape.ts';
import { nextFootnote } from '../footnote.ts';
import { linkFromPaste } from '../link.ts';
import { expandTemplate } from '../slash.ts';
import { placeBlock } from '../uploads.ts';
import { parseListLine } from './lists.ts';

/** 给选区加上或去掉成对的行内标记。没有选区时插入一对标记，光标停在中间。 */
export function toggleInline(open: string, close = open): StateCommand {
	return ({ state, dispatch }) => {
		const tx = state.changeByRange((range) => {
			const { doc } = state;
			const before = doc.sliceString(Math.max(0, range.from - open.length), range.from);
			const after = doc.sliceString(range.to, range.to + close.length);
			const inner = doc.sliceString(range.from, range.to);
			// 单字符标记（`*`）要和双字符的（`**`）区分开：外面再多一个同样的字就不算。
			const single = open.length === 1 && open === close;
			const outerOk =
				before === open &&
				after === close &&
				!(
					single &&
					doc.sliceString(range.from - 2, range.from - 1) === open &&
					doc.sliceString(range.to + 1, range.to + 2) === close
				);
			if (outerOk) {
				return {
					changes: [
						{ from: range.from - open.length, to: range.from },
						{ from: range.to, to: range.to + close.length },
					],
					range: EditorSelection.range(range.from - open.length, range.to - open.length),
				};
			}
			if (
				!range.empty &&
				inner.length >= open.length + close.length &&
				inner.startsWith(open) &&
				inner.endsWith(close) &&
				!(single && (inner.startsWith(open + open) || inner.endsWith(close + close)))
			) {
				return {
					changes: {
						from: range.from,
						to: range.to,
						insert: inner.slice(open.length, inner.length - close.length),
					},
					range: EditorSelection.range(range.from, range.to - open.length - close.length),
				};
			}
			return {
				changes: [
					{ from: range.from, insert: open },
					{ from: range.to, insert: close },
				],
				range: EditorSelection.range(range.from + open.length, range.to + open.length),
			};
		});
		dispatch(state.update(tx, { scrollIntoView: true, userEvent: 'input.format' }));
		return true;
	};
}

function selectedLines(state: EditorState) {
	const lines = new Set<number>();
	for (const r of state.selection.ranges) {
		const a = state.doc.lineAt(r.from).number;
		// 选区停在下一行行首时，那一行不算选中。
		const end = r.to > r.from && state.doc.lineAt(r.to).from === r.to ? r.to - 1 : r.to;
		const b = state.doc.lineAt(end).number;
		for (let n = a; n <= b; n++) lines.add(n);
	}
	return [...lines].sort((x, y) => x - y);
}

const HEADING = /^(#{1,6})[ \t]+|^#{1,6}$/;

/** 设成第 level 级标题；已经是这一级时改回正文。level 为 0 时直接改回正文。 */
export function setHeading(level: number): StateCommand {
	return ({ state, dispatch }) => {
		const changes: ChangeSpec[] = [];
		const lines = selectedLines(state);
		const all = lines.every((n) => HEADING.exec(state.doc.line(n).text)?.[1]?.length === level);
		for (const n of lines) {
			const line = state.doc.line(n);
			const m = HEADING.exec(line.text);
			const prefix = all || level === 0 ? '' : `${'#'.repeat(level)} `;
			changes.push({ from: line.from, to: line.from + (m?.[0].length ?? 0), insert: prefix });
		}
		const changeSet = state.changes(changes);
		dispatch(
			state.update({
				changes: changeSet,
				selection: state.selection.map(changeSet, 1),
				scrollIntoView: true,
				userEvent: 'input.format',
			}),
		);
		return true;
	};
}

export type LineKind = 'ul' | 'ol' | 'task' | 'quote';

const QUOTE = /^[ \t]*>[ \t]?/;

/** 把选中的行变成某种列表或引用；全部已经是这一种时还原成正文。 */
export function toggleLines(kind: LineKind): StateCommand {
	return ({ state, dispatch }) => {
		const lines = selectedLines(state).filter(
			(n, _i, all) => all.length === 1 || state.doc.line(n).text.trim() !== '',
		);
		const is = (text: string) => {
			if (kind === 'quote') return QUOTE.test(text);
			const item = parseListLine(text);
			if (!item || item.quote) return false;
			const task = /\[[ xX]\]/.test(text.slice(item.indent + item.markerWidth, item.contentStart));
			if (kind === 'task') return task;
			return !task && (kind === 'ol' ? item.ordered : !item.ordered);
		};
		const all = lines.every((n) => is(state.doc.line(n).text));
		const changes: ChangeSpec[] = [];
		let number = 1;
		for (const n of lines) {
			const line = state.doc.line(n);
			let strip = 0;
			if (kind === 'quote') strip = QUOTE.exec(line.text)?.[0].length ?? 0;
			else {
				const item = parseListLine(line.text);
				if (item && !item.quote) strip = item.contentStart;
			}
			const indent = kind === 'quote' ? '' : (/^[ \t]*/.exec(line.text)?.[0] ?? '');
			let prefix = '';
			if (!all) {
				if (kind === 'quote') prefix = '> ';
				else if (kind === 'ul') prefix = `${indent}- `;
				else if (kind === 'task') prefix = `${indent}- [ ] `;
				else prefix = `${indent}${number++}. `;
			} else if (kind !== 'quote') prefix = indent;
			changes.push({
				from: line.from,
				to: line.from + Math.max(strip, kind === 'quote' ? 0 : indent.length),
				insert: prefix,
			});
		}
		const changeSet = state.changes(changes);
		dispatch(
			state.update({
				changes: changeSet,
				selection: state.selection.map(changeSet, 1),
				scrollIntoView: true,
				userEvent: 'input.format',
			}),
		);
		return true;
	};
}

/** 选中的文字变成链接文字，并选中地址等着填；没有选区时选中链接文字。 */
export const insertLink: StateCommand = ({ state, dispatch }) => {
	const tx = state.changeByRange((range) => {
		const text = state.sliceDoc(range.from, range.to);
		if (range.empty) {
			const insert = '[链接文字](https://)';
			return {
				changes: { from: range.from, insert },
				range: EditorSelection.range(range.from + 1, range.from + 5),
			};
		}
		const url = 'https://';
		const insert = `[${text}](${url})`;
		const urlFrom = range.from + text.length + 3;
		return {
			changes: { from: range.from, to: range.to, insert },
			range: EditorSelection.range(urlFrom, urlFrom + url.length),
		};
	});
	dispatch(state.update(tx, { scrollIntoView: true, userEvent: 'input.format' }));
	return true;
};

/**
 * 在光标处插入一段模板（见 slash.ts 的约定）。块级模板独占几行，前后与别的段落之间补一个空行；
 * `replace` 给出时先删掉这一段（斜杠菜单用它删掉输入的 `/关键字`）。
 */
export function insertTemplate(
	state: EditorState,
	template: string,
	options: { block?: boolean; replace?: { from: number; to: number } } = {},
): TransactionSpec {
	const { text, from, to } = expandTemplate(template);
	const range = options.replace ?? state.selection.main;
	let insert = text;
	let offset = 0;
	if (options.block) {
		const startLine = state.doc.lineAt(range.from);
		const endLine = state.doc.lineAt(range.to);
		const beforeText = state.sliceDoc(startLine.from, range.from);
		const afterText = state.sliceDoc(range.to, endLine.to);
		let prefix = '';
		if (beforeText.trim() !== '') prefix = '\n\n';
		else if (startLine.number > 1 && state.doc.line(startLine.number - 1).text.trim() !== '')
			prefix = '\n';
		let suffix = '';
		if (afterText.trim() !== '') suffix = '\n\n';
		else if (
			endLine.number < state.doc.lines &&
			state.doc.line(endLine.number + 1).text.trim() !== ''
		)
			suffix = '\n';
		insert = prefix + text + suffix;
		offset = prefix.length;
	}
	const start = range.from + offset;
	return {
		changes: { from: range.from, to: range.to, insert },
		selection: EditorSelection.range(start + from, start + to),
		scrollIntoView: true,
		userEvent: 'input.format',
	};
}

export function templateCommand(template: string, block = false): StateCommand {
	return ({ state, dispatch }) => {
		dispatch(state.update(insertTemplate(state, template, { block })));
		return true;
	};
}

/** 在光标处插入脚注引用，并在文末补上对应的定义，光标落到定义里。 */
export const insertFootnote: StateCommand = ({ state, dispatch }) => {
	const id = nextFootnote(state.doc.toString());
	const at = state.selection.main.to;
	const end = state.doc.length;
	const tail = state.doc.sliceString(Math.max(0, end - 2), end);
	const gap = end === 0 ? '' : tail.endsWith('\n\n') ? '' : tail.endsWith('\n') ? '\n' : '\n\n';
	const def = `${gap}[^${id}]: `;
	const ref = `[^${id}]`;
	const placeholder = '注释内容';
	dispatch(
		state.update({
			changes: [
				{ from: at, insert: ref },
				{ from: end, insert: def + placeholder },
			],
			selection: EditorSelection.range(
				end + ref.length + def.length,
				end + ref.length + def.length + placeholder.length,
			),
			scrollIntoView: true,
			userEvent: 'input.format',
		}),
	);
	return true;
};

/* ── 表格 ─────────────────────────────────────────────── */

/** pos 所在的某种写法；正好在边上的也算。 */
function within(state: EditorState, pos: number, ...names: string[]) {
	for (const side of [-1, 1] as const)
		for (let node = syntaxTree(state).resolveInner(pos, side); node.parent; node = node.parent)
			if (names.includes(node.name)) return node;
	return null;
}

/** 把整张表格放进来：不拆开光标所在的这一行，也不插进另一张表格中间。代码里不放，给 null。 */
export function insertTable(state: EditorState, markdown: string): TransactionSpec | null {
	const { from, to, empty } = state.selection.main;
	if (within(state, from, 'FencedCode', 'CodeBlock')) return null;
	const removed = state.changes(empty ? [] : { from, to });
	const doc = removed.apply(state.doc);
	const line = doc.lineAt(from);
	const around = empty ? within(state, from, 'Table') : null;
	const at = around ? around.to : from === line.from ? from : line.to;
	const insert = placeBlock(doc.toString(), at, markdown);
	return {
		changes: removed.compose(ChangeSet.of({ from: at, insert }, doc.length)),
		selection: { anchor: at + insert.length },
		userEvent: 'input.paste',
		scrollIntoView: true,
	};
}

/** 一行里不在反斜杠之后的竖线位置。 */
export function pipes(text: string): number[] {
	const out: number[] = [];
	for (let i = 0; i < text.length; i++) {
		if (text[i] === '\\') i++;
		else if (text[i] === '|') out.push(i);
	}
	return out;
}

const isDelimiterRow = (text: string) => /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(text);

/** 一格的内容范围（行内偏移），去掉两侧空白；空格子时落在竖线后一格。 */
function cellRange(text: string, left: number, right: number) {
	let a = left + 1;
	let b = right;
	while (a < b && text[a] === ' ') a++;
	while (b > a && text[b - 1] === ' ') b--;
	if (a === b) {
		const at = Math.min(left + 2, right);
		return { from: at, to: at };
	}
	return { from: a, to: b };
}

/** 表格里 Tab 去下一格、Shift+Tab 回上一格；走出最后一格时在下面补一行。 */
export function moveCell(dir: 1 | -1): StateCommand {
	return ({ state, dispatch }) => {
		const main = state.selection.main;
		const table = within(state, main.head, 'Table');
		if (!table) return false;
		const doc = state.doc;
		const firstLine = doc.lineAt(table.from).number;
		const lastLine = doc.lineAt(table.to).number;
		let lineNo = doc.lineAt(main.head).number;
		let col = main.head - doc.line(lineNo).from;
		while (lineNo >= firstLine && lineNo <= lastLine) {
			const line = doc.line(lineNo);
			if (!isDelimiterRow(line.text)) {
				const bars = pipes(line.text);
				// 光标所在格的左边竖线是光标之前的最后一根；换行之后从行首（或行尾）重新数。
				const target = bars.findLastIndex((p) => p < col) + dir;
				const left = bars[target];
				const right = bars[target + 1];
				if (target >= 0 && left !== undefined && right !== undefined) {
					const cell = cellRange(line.text, left, right);
					dispatch(
						state.update({
							selection: EditorSelection.range(line.from + cell.from, line.from + cell.to),
							scrollIntoView: true,
						}),
					);
					return true;
				}
			}
			lineNo += dir;
			col = dir === 1 ? -1 : Number.POSITIVE_INFINITY;
		}
		if (dir === -1) return true;
		// 已经在最后一格：照表头的列数补一行空的。
		const header = doc.line(firstLine).text.trim();
		const columns =
			pipes(header).length + 1 - (header.startsWith('|') ? 1 : 0) - (header.endsWith('|') ? 1 : 0);
		const row = `\n|${'  |'.repeat(columns)}`;
		const end = doc.line(lastLine).to;
		dispatch(
			state.update({
				changes: { from: end, insert: row },
				selection: EditorSelection.cursor(end + 3),
				scrollIntoView: true,
				userEvent: 'input',
			}),
		);
		return true;
	};
}

/* ── 成对符号包住选区 ─────────────────────────────────── */

export const pairs: Readonly<Record<string, string>> = {
	'(': ')',
	'[': ']',
	'{': '}',
	'"': '"',
	"'": "'",
	'`': '`',
	'*': '*',
	_: '_',
	'~': '~',
	'=': '=',
	'|': '|',
	'（': '）',
	'「': '」',
	'『': '』',
	'【': '】',
	'《': '》',
	'〈': '〉',
	'“': '”',
	'‘': '’',
};

/**
 * 有选区时输入一个开符号，改成用这一对符号包住选区。写成事务过滤而不是键位，
 * 是为了让输入法提交的全角符号（「、《、“）走同一条路。
 */
export function wrapSelectionFilter(tr: Transaction): TransactionSpec | readonly TransactionSpec[] {
	if (!tr.docChanged || !tr.isUserEvent('input.type')) return tr;
	const ranges = tr.startState.selection.ranges;
	if (ranges.some((r) => r.empty)) return tr;
	const found: { range: SelectionRange; open: string; close: string }[] = [];
	let ok = true;
	tr.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
		const text = inserted.toString();
		const range = ranges.find((r) => r.from === fromA && r.to === toA);
		const close = pairs[text];
		if (!range || close === undefined) ok = false;
		else found.push({ range, open: text, close });
	});
	if (!ok || found.length !== ranges.length) return tr;
	const start = tr.startState;
	return start.update({
		changes: found.flatMap(({ range, open, close }) => [
			{ from: range.from, insert: open },
			{ from: range.to, insert: close },
		]),
		selection: EditorSelection.create(
			found.map(({ range, open }, i) => {
				const shift = found.slice(0, i).reduce((s, f) => s + f.open.length + f.close.length, 0);
				return EditorSelection.range(
					range.from + open.length + shift,
					range.to + open.length + shift,
				);
			}),
		),
		userEvent: 'input.type',
	});
}

/* ── 粘贴网址成链接 ───────────────────────────────────── */

/** 选中文字后粘贴一个网址，返回要替换成的链接写法；不该转换时返回 null。 */
export function linkForPaste(selected: string, pasted: string): string | null {
	const href = linkFromPaste(selected, pasted);
	return href && `[${selected.replace(/[[\]]/g, '\\$&')}](${destination(href)})`;
}
