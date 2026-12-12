/**
 * 在 CommonMark + GFM 之上补齐本站特有写法的语法树，只为高亮与结构识别服务；
 * 渲染仍以共用渲染器为准，所以这里宁可少认，不认错。
 */
import { styleTags, Tag, tags as t } from '@lezer/highlight';
import type {
	BlockContext,
	DelimiterType,
	InlineContext,
	Line,
	MarkdownConfig,
} from '@lezer/markdown';

export const mdTags = {
	math: Tag.define(),
	highlight: Tag.define(),
	spoiler: Tag.define(),
	ruby: Tag.define(),
	footnote: Tag.define(),
	callout: Tag.define(),
	directive: Tag.define(),
	listMark: Tag.define(),
};

const DOLLAR = 36;
const EQUALS = 61;
const PIPE = 124;
const BRACKET = 91;
const BRACE = 123;

const Highlight: DelimiterType = { resolve: 'Highlight', mark: 'HighlightMark' };
const Spoiler: DelimiterType = { resolve: 'Spoiler', mark: 'SpoilerMark' };

/** 成对的双字符行内标记（==高亮==、||剧透||），两侧的空白规则与删除线一致。 */
function doubled(type: DelimiterType, code: number) {
	return (cx: InlineContext, next: number, pos: number) => {
		if (next !== code || cx.char(pos + 1) !== code || cx.char(pos + 2) === code) return -1;
		const before = cx.slice(pos - 1, pos);
		const after = cx.slice(pos + 2, pos + 3);
		const spaceBefore = /\s|^$/.test(before);
		const spaceAfter = /\s|^$/.test(after);
		return cx.addDelimiter(type, pos, pos + 2, !spaceAfter, !spaceBefore);
	};
}

function inlineMath(cx: InlineContext, next: number, pos: number) {
	if (next !== DOLLAR || cx.char(pos + 1) === DOLLAR) return -1;
	const rest = cx.slice(pos + 1, cx.end);
	const match = /^(?=\S)(?:[^$\\]|\\.)*?\S\$|^\S\$/.exec(rest);
	if (!match) return -1;
	const end = pos + 1 + match[0].length;
	return cx.addElement(
		cx.elt('InlineMath', pos, end, [
			cx.elt('MathMark', pos, pos + 1),
			cx.elt('MathMark', end - 1, end),
		]),
	);
}

function footnoteRef(cx: InlineContext, next: number, pos: number) {
	if (next !== BRACKET || cx.char(pos + 1) !== 94) return -1;
	const match = /^\[\^[^\]\s]+\]/.exec(cx.slice(pos, cx.end));
	if (!match) return -1;
	return cx.addElement(cx.elt('FootnoteRef', pos, pos + match[0].length));
}

function calloutMark(cx: InlineContext, next: number, pos: number) {
	if (next !== BRACKET || pos !== cx.offset) return -1;
	const match = /^\[!(?:note|tip|important|warning|caution)\]/i.exec(cx.slice(pos, cx.end));
	if (!match) return -1;
	return cx.addElement(cx.elt('CalloutMark', pos, pos + match[0].length));
}

function ruby(cx: InlineContext, next: number, pos: number) {
	if (next !== BRACE) return -1;
	const match = /^\{([^{}|\n]+)\|([^{}\n]+)\}/.exec(cx.slice(pos, cx.end));
	if (!match) return -1;
	const bar = pos + 1 + (match[1] as string).length;
	const end = pos + match[0].length;
	return cx.addElement(
		cx.elt('Ruby', pos, end, [
			cx.elt('RubyMark', pos, pos + 1),
			cx.elt('RubyMark', bar, bar + 1),
			cx.elt('RubyText', bar + 1, end - 1),
			cx.elt('RubyMark', end - 1, end),
		]),
	);
}

const fenceOf = (line: Line) => line.text.slice(line.pos);

function mathBlock(cx: BlockContext, line: Line) {
	if (line.indent >= 4 || !fenceOf(line).startsWith('$$')) return false;
	const start = cx.lineStart + line.pos;
	const marks = [cx.elt('MathMark', start, start + 2)];
	const first = fenceOf(line).slice(2);
	let end = cx.lineStart + line.text.length;
	if (/\S.*\$\$\s*$/.test(first)) {
		const close = cx.lineStart + line.text.lastIndexOf('$$');
		marks.push(cx.elt('MathMark', close, close + 2));
		cx.nextLine();
	} else {
		while (cx.nextLine()) {
			const text = fenceOf(line);
			if (/^\$\$\s*$/.test(text)) {
				const at = cx.lineStart + line.pos;
				marks.push(cx.elt('MathMark', at, at + 2));
				end = cx.lineStart + line.text.length;
				cx.nextLine();
				break;
			}
			end = cx.lineStart + line.text.length;
		}
	}
	cx.addElement(cx.elt('MathBlock', start, end, marks));
	return true;
}

/** 指令只认独占一行的围栏（`:::details[…]`、`:::`）与叶子指令（`::bilibili{…}`）；容器里的正文照常解析。 */
function directiveLine(cx: BlockContext, line: Line) {
	if (line.indent >= 4) return false;
	const text = fenceOf(line);
	const match = /^(:{2,})([a-zA-Z][\w-]*)?(.*)$/.exec(text);
	if (!match) return false;
	const colons = match[1] as string;
	const name = match[2] ?? '';
	if (colons.length === 2 && !name) return false;
	if (!name && (match[3] ?? '').trim()) return false;
	const start = cx.lineStart + line.pos;
	const children = [cx.elt('DirectiveMark', start, start + colons.length)];
	if (name)
		children.push(
			cx.elt('DirectiveName', start + colons.length, start + colons.length + name.length),
		);
	cx.addElement(cx.elt('Directive', start, cx.lineStart + line.text.length, children));
	cx.nextLine();
	return true;
}

/** 脚注定义要抢在链接定义之前识别，否则 `[^1]: 内容` 会被当成链接定义。 */
function footnoteDef(cx: BlockContext, line: Line) {
	if (line.indent >= 4) return false;
	const text = fenceOf(line);
	const match = /^\[\^[^\]\s]+\]:/.exec(text);
	if (!match) return false;
	const start = cx.lineStart + line.pos;
	const labelEnd = start + match[0].length;
	const end = cx.lineStart + line.text.length;
	cx.addElement(
		cx.elt('FootnoteDefinition', start, end, [
			cx.elt('FootnoteLabel', start, labelEnd),
			...cx.parser.parseInline(line.text.slice(line.pos + match[0].length), labelEnd),
		]),
	);
	cx.nextLine();
	return true;
}

export const gardenSyntax: MarkdownConfig = {
	// 列表的标记单独上色；内置的样式把它和别的标记归成一类。
	props: [styleTags({ ListMark: mdTags.listMark, TaskMarker: mdTags.listMark })],
	defineNodes: [
		{ name: 'Highlight', style: mdTags.highlight },
		{ name: 'HighlightMark', style: t.processingInstruction },
		{ name: 'Spoiler', style: mdTags.spoiler },
		{ name: 'SpoilerMark', style: t.processingInstruction },
		{ name: 'InlineMath', style: mdTags.math },
		{ name: 'MathBlock', block: true, style: mdTags.math },
		{ name: 'MathMark', style: t.processingInstruction },
		{ name: 'FootnoteRef', style: mdTags.footnote },
		{ name: 'FootnoteDefinition', block: true },
		{ name: 'FootnoteLabel', style: mdTags.footnote },
		{ name: 'CalloutMark', style: mdTags.callout },
		{ name: 'Ruby', style: mdTags.ruby },
		{ name: 'RubyMark', style: t.processingInstruction },
		{ name: 'RubyText', style: t.annotation },
		{ name: 'Directive', block: true, style: mdTags.directive },
		{ name: 'DirectiveMark', style: t.processingInstruction },
		{ name: 'DirectiveName', style: t.keyword },
	],
	parseBlock: [
		{ name: 'MathBlock', parse: mathBlock, before: 'FencedCode' },
		{ name: 'Directive', parse: directiveLine, before: 'FencedCode' },
		{ name: 'FootnoteDefinition', parse: footnoteDef, before: 'LinkReference' },
	],
	parseInline: [
		{ name: 'CalloutMark', parse: calloutMark, before: 'Link' },
		{ name: 'FootnoteRef', parse: footnoteRef, before: 'Link' },
		{ name: 'InlineMath', parse: inlineMath, before: 'Escape' },
		{ name: 'Ruby', parse: ruby },
		{ name: 'Highlight', parse: doubled(Highlight, EQUALS), after: 'Emphasis' },
		{ name: 'Spoiler', parse: doubled(Spoiler, PIPE), after: 'Emphasis' },
	],
};
