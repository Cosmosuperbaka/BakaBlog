/** 可视编辑的动作：工具栏、快捷键、斜杠菜单共用。 */
import {
	chainCommands,
	exitCode,
	lift,
	setBlockType,
	toggleMark,
	wrapIn,
} from 'prosemirror-commands';
import { redo, undo } from 'prosemirror-history';
import type { Attrs, Node, NodeType, ResolvedPos } from 'prosemirror-model';
import { liftListItem, sinkListItem, splitListItem, wrapInList } from 'prosemirror-schema-list';
import {
	type Command as Action,
	type EditorState,
	Selection,
	TextSelection,
	type Transaction,
} from 'prosemirror-state';
import { expandTemplate } from '../slash.ts';
import type { Active, BlockStyle, Command } from '../types.ts';
import { readMarkdown } from './markdown.ts';
import { schema } from './schema.ts';

const { nodes, marks } = schema;

/** 光标往外数，最近的一个某类祖先所在的深度；没有就是 null。 */
function ancestor($pos: ResolvedPos, ...types: NodeType[]) {
	for (let depth = $pos.depth; depth > 0; depth--)
		if (types.includes($pos.node(depth).type)) return depth;
	return null;
}

export function active(state: EditorState): Active {
	const { $from, empty } = state.selection;
	const on = new Set<Command>();
	const carried = empty ? (state.storedMarks ?? $from.marks()) : [];
	const has = (name: 'strong' | 'em' | 'strike' | 'code' | 'link') =>
		empty
			? carried.some((mark) => mark.type === marks[name])
			: state.doc.rangeHasMark(state.selection.from, state.selection.to, marks[name]);
	if (has('strong')) on.add('bold');
	if (has('em')) on.add('italic');
	if (has('strike')) on.add('strike');
	if (has('code')) on.add('code');
	if (has('link')) on.add('link');
	const list = ancestor($from, nodes.bullet_list, nodes.ordered_list);
	if (list !== null) {
		const item = ancestor($from, nodes.list_item);
		if (item !== null && $from.node(item).attrs.checked !== null) on.add('task');
		else on.add($from.node(list).type === nodes.ordered_list ? 'ol' : 'ul');
	}
	if (ancestor($from, nodes.blockquote) !== null) on.add('quote');
	if (ancestor($from, nodes.callout) !== null) on.add('callout');
	if ($from.parent.type === nodes.code_block) on.add('codeBlock');
	return { block: style($from.parent), on };
}

function style(node: Node): BlockStyle {
	if (node.type === nodes.paragraph) return 'paragraph';
	const { level } = node.attrs;
	return node.type === nodes.heading && level >= 2 && level <= 4
		? (`h${level}` as BlockStyle)
		: 'other';
}

/** 已经是这种块就改回正文，否则改过去。 */
const toggleBlock =
	(type: NodeType, attrs?: Attrs): Action =>
	(state, dispatch) =>
		state.selection.$from.parent.hasMarkup(type, attrs)
			? setBlockType(nodes.paragraph)(state, dispatch)
			: setBlockType(type, attrs)(state, dispatch);

const toggleWrap =
	(type: NodeType): Action =>
	(state, dispatch) => {
		const depth = ancestor(state.selection.$from, type);
		if (depth === null) return wrapIn(type)(state, dispatch);
		const { $from } = state.selection;
		const wrapper = $from.node(depth);
		// 整个外框拆掉，里面的块原样留下；不是只把光标这一段挪出来。
		if (dispatch) {
			const start = $from.before(depth);
			const offset = state.selection.head - 1;
			const tr = state.tr.replaceWith(start, start + wrapper.nodeSize, wrapper.content);
			tr.setSelection(Selection.near(tr.doc.resolve(Math.max(0, offset))));
			dispatch(tr.scrollIntoView());
		}
		return true;
	};

/** 三种列表互相切换；已经是这一种就退出列表。 */
const toggleList =
	(kind: 'ul' | 'ol' | 'task'): Action =>
	(state, dispatch) => {
		const { $from } = state.selection;
		const type = kind === 'ol' ? nodes.ordered_list : nodes.bullet_list;
		const depth = ancestor($from, nodes.bullet_list, nodes.ordered_list);
		if (depth !== null && active(state).on.has(kind))
			return liftListItem(nodes.list_item)(state, dispatch);
		const mark = (tr: Transaction, at: number) => {
			const list = tr.doc.nodeAt(at);
			list?.forEach((item, offset) => {
				const checked = kind === 'task' ? (item.attrs.checked ?? false) : null;
				if (item.attrs.checked !== checked)
					tr.setNodeAttribute(at + 1 + offset, 'checked', checked);
			});
			return tr;
		};
		if (depth !== null) {
			const at = $from.before(depth);
			const { tight } = $from.node(depth).attrs;
			dispatch?.(mark(state.tr.setNodeMarkup(at, type, { tight }), at));
			return true;
		}
		return wrapInList(type)(
			state,
			dispatch &&
				((tr) => {
					const inside = ancestor(tr.selection.$from, type);
					dispatch(inside === null ? tr : mark(tr, tr.selection.$from.before(inside)));
				}),
		);
	};

/** 放进整块内容：空段落直接换掉，代码与原文块里不能再套块，就放在它后面。 */
export function insertBlocks(tr: Transaction, blocks: readonly Node[]) {
	const { $from } = tr.selection;
	const { parent } = $from;
	const depth = $from.depth;
	let from: number;
	let to: number;
	if (depth === 0) from = to = tr.selection.to;
	else if (parent.type === nodes.paragraph && parent.content.size === 0) {
		from = $from.before(depth);
		to = $from.after(depth);
		// 列表项的第一段不能没有，留着它，块放在后面。
		if ($from.node(depth - 1).type === nodes.list_item && $from.index(depth - 1) === 0) from = to;
	} else from = to = $from.after(depth);
	const last = blocks.at(-1);
	const end = tr.doc.resolve(to);
	const trailing = last && !last.isTextblock && !end.nodeAfter ? [nodes.paragraph.create()] : [];
	tr.replaceWith(from, to, [...blocks, ...trailing]);
	return from;
}

const templates = {
	table: '| ⟨表头⟩ | 表头 |\n| --- | --- |\n|  |  |',
	math: '$$\n⟨E = mc^2⟩\n$$',
} as const;

/** 按斜杠菜单的模板插入：独占几行的整块放进去，行内的接在光标处；尖括号标出的文字选中。 */
export function insertTemplate(tr: Transaction, template: string, block: boolean) {
	const { text, from, to } = expandTemplate(template);
	const parsed = readMarkdown(text).doc;
	const only = parsed.childCount === 1 ? parsed.firstChild : null;
	if (!block && only?.type === nodes.paragraph) {
		const start = tr.selection.from;
		tr.replaceWith(start, tr.selection.to, only.content);
		let picked: [number, number] | null = null;
		const wanted = text.slice(from, to);
		tr.doc.nodesBetween(start, start + only.content.size, (node, pos) => {
			if (!picked && wanted && node.isText && node.text === wanted)
				picked = [pos, pos + node.nodeSize];
		});
		if (picked) tr.setSelection(TextSelection.create(tr.doc, ...(picked as [number, number])));
		return tr.scrollIntoView();
	}
	const at = insertBlocks(tr, parsed.children);
	const first = tr.doc.nodeAt(at);
	if (first?.type === nodes.raw && first.textContent.startsWith(text.trimEnd()))
		tr.setSelection(TextSelection.create(tr.doc, at + 1 + from, at + 1 + to));
	else tr.setSelection(Selection.near(tr.doc.resolve(at + 1)));
	return tr.scrollIntoView();
}

const template =
	(text: string): Action =>
	(state, dispatch) => {
		dispatch?.(insertTemplate(state.tr, text, true));
		return true;
	};

const rule: Action = (state, dispatch) => {
	if (dispatch) {
		const { tr } = state;
		const at = insertBlocks(tr, [nodes.rule.create()]);
		dispatch(tr.setSelection(Selection.near(tr.doc.resolve(at + 1))).scrollIntoView());
	}
	return true;
};

/** 链接要填地址，由编辑面自己处理，这里没有。 */
export const actions: Record<Exclude<Command, 'link'>, Action> = {
	paragraph: setBlockType(nodes.paragraph),
	h2: toggleBlock(nodes.heading, { level: 2 }),
	h3: toggleBlock(nodes.heading, { level: 3 }),
	h4: toggleBlock(nodes.heading, { level: 4 }),
	bold: toggleMark(marks.strong),
	italic: toggleMark(marks.em),
	strike: toggleMark(marks.strike),
	code: toggleMark(marks.code),
	ul: toggleList('ul'),
	ol: toggleList('ol'),
	task: toggleList('task'),
	quote: toggleWrap(nodes.blockquote),
	callout: toggleWrap(nodes.callout),
	codeBlock: (state, dispatch) =>
		state.selection.$from.parent.type === nodes.code_block
			? setBlockType(nodes.paragraph)(state, dispatch)
			: setBlockType(nodes.code_block)(state, dispatch),
	table: template(templates.table),
	math: template(templates.math),
	rule,
	undo,
	redo,
};

/* ── 键盘 ───────────────────────────────────────────── */

/** 列表里回车分出下一项；任务的下一项从没勾选开始。 */
export const splitItem: Action = (state, dispatch, view) => {
	const depth = ancestor(state.selection.$from, nodes.list_item);
	if (depth === null) return false;
	const { checked } = state.selection.$from.node(depth).attrs;
	return splitListItem(nodes.list_item, { checked: checked === null ? null : false })(
		state,
		dispatch,
		view,
	);
};

const inCode = (state: EditorState) => !!state.selection.$from.parent.type.spec.code;

/** 代码里的 Tab 输入缩进；列表里加深一级，缩不进去也吃掉，免得焦点跳走。其余地方不拦。 */
export const indent: Action = (state, dispatch) => {
	if (inCode(state)) {
		dispatch?.(state.tr.insertText('  ').scrollIntoView());
		return true;
	}
	if (ancestor(state.selection.$from, nodes.list_item) === null) return false;
	sinkListItem(nodes.list_item)(state, dispatch);
	return true;
};
export const outdent: Action = (state, dispatch) => {
	if (ancestor(state.selection.$from, nodes.list_item) === null) return inCode(state);
	liftListItem(nodes.list_item)(state, dispatch);
	return true;
};

/** 平时原文块的源码是藏着的，方向键走不进去，这里替它把光标送进去。 */
export const enterRaw =
	(dir: 1 | -1, axis: 'line' | 'char'): Action =>
	(state, dispatch, view) => {
		const { $head, empty } = state.selection;
		if (!empty || $head.depth === 0) return false;
		const side = dir < 0 ? (axis === 'line' ? 'up' : 'left') : axis === 'line' ? 'down' : 'right';
		if (view ? !view.endOfTextblock(side) : true) return false;
		const edge = dir < 0 ? $head.before() : $head.after();
		const $edge = state.doc.resolve(edge);
		const next = dir < 0 ? $edge.nodeBefore : $edge.nodeAfter;
		if (next?.type !== nodes.raw) return false;
		const target = dir < 0 ? edge - 1 : edge + 1;
		dispatch?.(state.tr.setSelection(TextSelection.create(state.doc, target)).scrollIntoView());
		return true;
	};

/** 段首按退格，前面是原文块时进到它的末尾，不把这一段的字并进源码里。 */
export const backspaceRaw: Action = (state, dispatch) => {
	const { $from, empty } = state.selection;
	if (!empty || $from.depth === 0 || $from.parentOffset > 0) return false;
	const before = $from.before();
	if (state.doc.resolve(before).nodeBefore?.type !== nodes.raw) return false;
	if (dispatch) {
		const { tr } = state;
		if ($from.parent.content.size === 0) tr.delete(before, $from.after());
		dispatch(tr.setSelection(TextSelection.create(tr.doc, before - 1)).scrollIntoView());
	}
	return true;
};

/** 引用、提示框里空段落按回车退出来。 */
export const leaveWrap: Action = (state, dispatch) => {
	const { $from, empty } = state.selection;
	if (!empty || $from.parent.type !== nodes.paragraph || $from.parent.content.size) return false;
	if (ancestor($from, nodes.blockquote, nodes.callout) !== $from.depth - 1) return false;
	return lift(state, dispatch);
};

/** 标题写不了硬换行，不接手，留给回车处理。 */
export const hardBreak: Action = chainCommands(exitCode, (state, dispatch) => {
	if (state.selection.$from.parent.type === nodes.heading) return false;
	dispatch?.(state.tr.replaceSelectionWith(nodes.hard_break.create()).scrollIntoView());
	return true;
});
