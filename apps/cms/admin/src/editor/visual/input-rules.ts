/** 边打边转换的 Markdown 写法。转换后立刻按退格会还原成刚打的字。 */
import {
	InputRule,
	inputRules,
	textblockTypeInputRule,
	wrappingInputRule,
} from 'prosemirror-inputrules';
import type { MarkType, Node } from 'prosemirror-model';
import { type EditorState, TextSelection } from 'prosemirror-state';
import { insertBlocks } from './commands.ts';
import { readMarkdown } from './markdown.ts';
import { type CalloutKind, schema } from './schema.ts';

const { nodes, marks } = schema;

/** `**字**` 这类成对的分隔符：合上时去掉分隔符，中间换成对应的格式。 */
function pair(delimiter: string, type: MarkType, pattern: RegExp) {
	return new InputRule(pattern, (state, match, start, end) => {
		const lead = match[1] ?? '';
		const text = match[2] ?? '';
		const from = start + lead.length;
		const width = delimiter.length;
		const tr = state.tr;
		// 最后一个字符还没写进文档，所以结尾少删一个。
		tr.delete(end - (width - 1), end).delete(from, from + width);
		return tr.addMark(from, from + text.length, type.create()).removeStoredMark(type);
	});
}

/** 高亮、遮罩、行内公式这些没有对应格式的写法：分隔符变成不可拆的小块，中间的字照常编辑。 */
function literal(pattern: RegExp) {
	return new InputRule(pattern, (state, match, start, end) => {
		const lead = match[1] ?? '';
		const block = readMarkdown(match[0].slice(lead.length)).doc.firstChild;
		if (block?.type !== nodes.paragraph) return null;
		let found = false;
		block.forEach((child) => {
			if (child.type === nodes.raw_inline) found = true;
		});
		return found ? state.tr.replaceWith(start + lead.length, end, block.content) : null;
	});
}

/** 打完的这一段整个换成一块，光标落到后面一段的开头。 */
function become(state: EditorState, start: number, end: number, block: Node) {
	const tr = state.tr.delete(start, end);
	const after = insertBlocks(tr, [block]) + block.nodeSize;
	if (!tr.doc.resolve(after).nodeAfter) tr.insert(after, nodes.paragraph.create());
	return tr.doc.resolve(after).nodeAfter?.isTextblock
		? tr.setSelection(TextSelection.create(tr.doc, after + 1))
		: tr;
}

export const rules = inputRules({
	rules: [
		textblockTypeInputRule(/^(#{2,4})\s$/, nodes.heading, (match) => ({
			level: (match[1] as string).length,
		})),
		textblockTypeInputRule(/^```([\w+#-]*)\s$/, nodes.code_block, (match) => ({
			lang: match[1] ?? '',
		})),
		wrappingInputRule(/^\s*([-*+])\s$/, nodes.bullet_list),
		wrappingInputRule(
			/^(\d{1,9})[.)]\s$/,
			nodes.ordered_list,
			(match) => ({ start: Number(match[1]) }),
			(match, node) => node.childCount + node.attrs.start === Number(match[1]),
		),
		wrappingInputRule(/^\s*[>》]\s$/, nodes.blockquote),
		// 列表项开头写 [ ] 变成任务。
		new InputRule(/^\[([ xX]?)\]\s$/, (state, match, start, end) => {
			const $start = state.doc.resolve(start);
			if ($start.depth < 2 || $start.node(-1).type !== nodes.list_item || $start.index(-1) !== 0)
				return null;
			return state.tr
				.delete(start, end)
				.setNodeAttribute($start.before(-1), 'checked', /x/i.test(match[1] ?? ''));
		}),
		// 引用里写 [!NOTE] 变成提示框。
		new InputRule(/^\[!(note|tip|important|warning|caution)\]$/i, (state, match, start, end) => {
			const $start = state.doc.resolve(start);
			if ($start.depth < 2 || $start.node(-1).type !== nodes.blockquote || $start.index(-1) !== 0)
				return null;
			return state.tr.delete(start, end).setNodeMarkup($start.before(-1), nodes.callout, {
				kind: (match[1] as string).toLowerCase() as CalloutKind,
				title: '',
			});
		}),
		new InputRule(/^(?:---|\*\*\*|———|——-)$/, (state, _match, start, end) =>
			state.doc.resolve(start).parent.type === nodes.paragraph
				? become(state, start, end, nodes.rule.create())
				: null,
		),
		// 独占一段的 $$…$$ 是公式块。
		new InputRule(/^\$\$[^$]+\$\$$/, (state, match, start, end) => {
			const $end = state.doc.resolve(end);
			if ($end.parent.type !== nodes.paragraph || end !== $end.end()) return null;
			const block = readMarkdown(match[0]).doc.firstChild;
			return block?.type === nodes.raw ? become(state, start, end, block) : null;
		}),
		pair('**', marks.strong, /(^|[^*])\*\*([^\s*](?:[^*]*[^\s*])?)\*\*$/),
		pair('*', marks.em, /(^|[^*])\*([^\s*](?:[^*]*[^\s*])?)\*$/),
		pair('~~', marks.strike, /(^|[^~])~~([^\s~](?:[^~]*[^\s~])?)~~$/),
		pair('`', marks.code, /(^|[^`])`([^`]+)`$/),
		literal(/(^|[^=])==[^\s=](?:[^=]*[^\s=])?==$/),
		literal(/(^|[^|])\|\|[^\s|](?:[^|]*[^\s|])?\|\|$/),
		literal(/(^|[^$\\\d])\$[^\s$](?:[^$]*[^\s$])?\$$/),
		// 脚注的引用要等注释写好才成立，所以直接按原文放进去，不经过解析。
		new InputRule(/\[\^[^\]\s]+\]$/, (state, match, start, end) =>
			state.tr.replaceWith(start, end, nodes.raw_inline.create({ text: match[0] })),
		),
	],
});
