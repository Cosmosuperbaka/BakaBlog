/**
 * 编辑区的外观：颜色全部引用设计令牌，令牌自己用 light-dark() 跟随昼夜，这里不分两套。
 * 不合成粗体与斜体，所以「更重」与「强调」只靠字号、字族与颜色。
 */
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import { mdTags } from './syntax.ts';

const mark = { color: 'var(--ink-faint)' };

export const gardenHighlight = syntaxHighlighting(
	HighlightStyle.define([
		{ tag: t.heading1, fontSize: 'var(--fs-3)', lineHeight: '1.5', color: 'var(--ink)' },
		{ tag: t.heading2, fontSize: 'var(--fs-2)', lineHeight: '1.6', color: 'var(--ink)' },
		{ tag: t.heading3, fontSize: 'calc(var(--fs-1) * 1.08)', color: 'var(--ink)' },
		{ tag: [t.heading4, t.heading5, t.heading6], color: 'var(--ink)' },
		{ tag: t.processingInstruction, ...mark },
		{ tag: t.emphasis, fontFamily: 'var(--f-kai)', color: 'var(--ink)' },
		{
			tag: t.strong,
			color: 'var(--ink)',
			textEmphasis: 'filled dot var(--cinnabar)',
			textEmphasisPosition: 'under right',
		},
		{ tag: t.strikethrough, textDecoration: 'line-through', color: 'var(--ink-soft)' },
		{ tag: t.link, color: 'var(--link)' },
		{ tag: t.url, color: 'var(--ink-faint)', fontSize: '0.92em', wordBreak: 'break-all' },
		{ tag: t.labelName, color: 'var(--link)' },
		{
			tag: t.monospace,
			fontFamily: 'var(--f-mono)',
			fontSize: '0.88em',
		},
		{ tag: t.quote, fontFamily: 'var(--f-kai)', color: 'var(--ink-soft)' },
		{
			tag: mdTags.listMark,
			color: 'var(--accent)',
			fontFamily: 'var(--f-mono)',
			fontSize: '0.9em',
		},
		{ tag: t.atom, fontFamily: 'var(--f-mono)', fontSize: '0.88em', color: 'var(--accent)' },
		{ tag: t.contentSeparator, color: 'var(--line-strong)', letterSpacing: '0.2em' },
		{
			tag: [t.angleBracket, t.tagName, t.attributeName, t.attributeValue],
			color: 'var(--ink-faint)',
			fontFamily: 'var(--f-mono)',
			fontSize: '0.86em',
		},
		{ tag: t.comment, color: 'var(--ink-faint)', fontStyle: 'normal' },
		{ tag: t.escape, color: 'var(--ink-faint)' },
		{
			tag: mdTags.math,
			color: 'var(--ultramarine)',
			fontFamily: 'var(--f-mono)',
			fontSize: '0.9em',
		},
		{
			tag: mdTags.highlight,
			backgroundColor: 'color-mix(in oklab, var(--gamboge) 22%, transparent)',
			borderRadius: '2px',
		},
		{
			tag: mdTags.spoiler,
			backgroundColor: 'color-mix(in oklab, var(--ink) 12%, transparent)',
			borderRadius: '2px',
		},
		{
			tag: mdTags.footnote,
			color: 'var(--gamboge)',
			fontFamily: 'var(--f-mono)',
			fontSize: '0.86em',
		},
		{
			tag: mdTags.callout,
			color: 'var(--chalk-hi)',
			backgroundColor: 'var(--accent)',
			fontFamily: 'var(--f-mono)',
			fontSize: '0.8em',
			padding: '0.1em 0.35em',
			borderRadius: 'var(--r-seal)',
		},
		{
			tag: mdTags.directive,
			color: 'var(--accent)',
			fontFamily: 'var(--f-mono)',
			fontSize: '0.9em',
		},
		{ tag: t.keyword, color: 'var(--accent)' },
		{ tag: mdTags.ruby, color: 'var(--ink)' },
		{ tag: t.annotation, color: 'var(--ink-soft)', fontFamily: 'var(--f-kai)', fontSize: '0.88em' },
	]),
);

export const gardenTheme = EditorView.theme({
	'&': {
		height: '100%',
		color: 'var(--ink)',
		backgroundColor: 'transparent',
		fontFamily: 'var(--f-serif)',
		fontWeight: 'var(--w-serif)',
		fontSize: 'var(--fs-1)',
	},
	'&.cm-focused': { outline: 'none' },
	'.cm-scroller': {
		fontFamily: 'inherit',
		lineHeight: '1.9',
		// 版心居中：行号跟着正文一起靠中，标记才贴得住对应的行。
		paddingInline: 'max(var(--s-3), calc((100% - var(--editor-measure, 38em) - 3.5em) / 2))',
		paddingBlock: 'var(--s-6) 40vh',
		scrollPaddingBlock: 'var(--s-7)',
	},
	'.cm-content': {
		maxWidth: 'var(--editor-measure, 38em)',
		padding: '0',
		caretColor: 'var(--ink)',
		lineBreak: 'strict',
	},
	'.cm-line': { padding: '0 0 0 var(--s-3)' },
	'.cm-cursor, .cm-dropCursor': { borderLeft: '2px solid var(--ink)', marginLeft: '-1px' },
	'&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection':
		{ backgroundColor: 'color-mix(in oklab, var(--ultramarine) 20%, transparent) !important' },
	'.cm-gutters': {
		backgroundColor: 'transparent',
		border: 'none',
		color: 'var(--ink-faint)',
		fontFamily: 'var(--f-mono)',
		fontSize: 'var(--fs--2)',
	},
	'.cm-lineNumbers .cm-gutterElement': {
		minWidth: '2.4em',
		padding: '0 var(--s-2) 0 0',
		display: 'flex',
		alignItems: 'baseline',
		justifyContent: 'flex-end',
		// 行号与正文的第一行对齐：行高不同，靠基线。
		paddingTop: '0.3em',
		opacity: '0.7',
	},
	'.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--ink-soft)' },
	'.cm-activeLineGutter.cm-gutterElement': { opacity: '1' },
	'.cm-placeholder': { color: 'var(--ink-faint)', fontFamily: 'var(--f-kai)' },
	// 代码块：绀纸金泥，与正文里的代码块同一种纸。
	'.cm-md-code': {
		backgroundColor: 'var(--indigo-paper)',
		color: 'var(--gilt)',
		fontFamily: 'var(--f-mono)',
		fontSize: '0.88em',
		lineHeight: '1.75',
		paddingInline: 'var(--s-4) !important',
	},
	'.cm-md-code .ͼ1, .cm-md-code *': { color: 'inherit' },
	'.cm-md-code-first': {
		borderTopLeftRadius: 'var(--r-ctl)',
		borderTopRightRadius: 'var(--r-ctl)',
		paddingTop: 'var(--s-1) !important',
	},
	'.cm-md-code-last': {
		borderBottomLeftRadius: 'var(--r-ctl)',
		borderBottomRightRadius: 'var(--r-ctl)',
		paddingBottom: 'var(--s-1) !important',
	},
	'.cm-md-code-first, .cm-md-code-last': { color: 'var(--gilt-soft)' },
	'.cm-md-math': { backgroundColor: 'var(--chalk-lo)' },
	'.cm-md-math-first': {
		borderTopLeftRadius: 'var(--r-ctl)',
		borderTopRightRadius: 'var(--r-ctl)',
	},
	'.cm-md-math-last': {
		borderBottomLeftRadius: 'var(--r-ctl)',
		borderBottomRightRadius: 'var(--r-ctl)',
	},
	'.cm-md-quote': {
		boxShadow: 'inset 2px 0 0 var(--malachite)',
		paddingLeft: 'var(--s-4) !important',
	},
	'.cm-md-table': { fontFamily: 'var(--f-mono)', fontSize: '0.88em' },
	'.cm-md-hr': { color: 'var(--line-strong)' },
	'.cm-md-h': { paddingTop: '0.35em !important' },
	// 段与段之间的空行在源码里只起分隔作用，压矮一些，一屏能多看几段。
	'.cm-md-blank': { lineHeight: '1.1' },
	// 问题标记：与行号同列，颜色按严重程度。
	'.cm-issue-gutter .cm-gutterElement': {
		width: '0.9em',
		display: 'flex',
		justifyContent: 'center',
		paddingTop: '0.62em',
	},
	'.cm-issue-mark': {
		display: 'block',
		inlineSize: '0.55em',
		blockSize: '0.55em',
		borderRadius: '50%',
		cursor: 'pointer',
	},
	'.cm-issue-mark[data-level="error"]': { backgroundColor: 'var(--danger)' },
	'.cm-issue-mark[data-level="warning"]': { backgroundColor: 'var(--warn)' },
	'.cm-issue-mark[data-level="hint"]': {
		boxShadow: 'inset 0 0 0 1.5px var(--ink-faint)',
	},
	'.cm-issue-line': {
		backgroundImage:
			'linear-gradient(to right, color-mix(in oklab, var(--issue-color) 9%, transparent), transparent 70%)',
	},
	'.cm-issue-line[data-level="error"]': { '--issue-color': 'var(--danger)' },
	'.cm-issue-line[data-level="warning"]': { '--issue-color': 'var(--warn)' },
	'.cm-issue-line[data-level="hint"]': { '--issue-color': 'var(--ink-faint)' },
	// 上传中的占位。
	'.cm-upload': {
		display: 'flex',
		inlineSize: 'fit-content',
		alignItems: 'center',
		gap: 'var(--s-2)',
		margin: 'var(--s-1) 0 var(--s-1) var(--s-3)',
		padding: '0 var(--s-2)',
		border: '1px dashed var(--line-strong)',
		borderRadius: 'var(--r-ctl)',
		color: 'var(--ink-soft)',
		fontFamily: 'var(--f-kai)',
		fontSize: 'var(--fs--1)',
		lineHeight: '1.8',
	},
	'.cm-upload::before': {
		content: '""',
		inlineSize: '0.8em',
		blockSize: '0.8em',
		borderRadius: '50%',
		border: '1.5px solid var(--line-strong)',
		borderTopColor: 'var(--ultramarine)',
		animation: 'cm-upload-spin 0.9s linear infinite',
	},
	'@keyframes cm-upload-spin': { to: { transform: 'rotate(1turn)' } },
	'@media (prefers-reduced-motion: reduce)': {
		'.cm-upload::before': { animation: 'none' },
	},
	// 查找替换面板。
	'.cm-panels': {
		backgroundColor: 'var(--chalk-hi)',
		color: 'var(--ink)',
		fontFamily: 'var(--f-serif)',
	},
	'.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--line)' },
	'.cm-panels.cm-panels-bottom': { borderTop: '1px solid var(--line)' },
	'.cm-search': {
		display: 'flex',
		flexWrap: 'wrap',
		alignItems: 'center',
		gap: 'var(--s-2)',
		padding: 'var(--s-2) 2.8em var(--s-2) var(--s-4) !important',
		fontSize: 'var(--fs--1)',
	},
	// 内置面板的元素顺序是「查找框、三个按钮、三个选项、换行、替换框、两个按钮」，
	// 这里把选项挪到第二行末尾：第一行只管查找，第二行替换，两个输入框都能拉长。
	// 内置主题给每个控件留了外边距，和上面的 gap 叠在一起太松，这里统一交给 gap。
	'.cm-panel.cm-search input, .cm-panel.cm-search button, .cm-panel.cm-search label': {
		margin: '0',
	},
	'.cm-search input[name=search]': { order: '1', flex: '1 1 14em' },
	'.cm-search button[name=next], .cm-search button[name=prev], .cm-search button[name=select]': {
		order: '2',
	},
	// <br> 在弹性布局里撑不开一整行，换成伪元素来断行。
	'.cm-search br': { display: 'none' },
	'.cm-search::after': { content: '""', order: '3', flexBasis: '100%', height: '0' },
	'.cm-search input[name=replace]': { order: '4', flex: '1 1 10em' },
	'.cm-search button[name=replace], .cm-search button[name=replaceAll]': { order: '5' },
	'.cm-search label': {
		order: '6',
		marginInlineStart: 'var(--s-1) !important',
		display: 'inline-flex',
		alignItems: 'center',
		gap: 'var(--s-1)',
		color: 'var(--ink-soft)',
		fontSize: 'var(--fs--1)',
		cursor: 'pointer',
	},
	'.cm-search input[type=checkbox]': { accentColor: 'var(--ultramarine)', margin: '0' },
	'.cm-textfield': {
		font: 'inherit',
		fontFamily: 'var(--f-mono)',
		fontSize: 'var(--fs--1)',
		color: 'var(--ink)',
		backgroundColor: 'var(--chalk)',
		border: '1px solid var(--line-strong)',
		borderRadius: 'var(--r-ctl)',
		padding: '0.2em 0.5em',
		minWidth: '8em',
		margin: '0',
	},
	'.cm-textfield:focus-visible': { outline: '2px solid var(--focus)', outlineOffset: '1px' },
	'.cm-button': {
		font: 'inherit',
		fontSize: 'var(--fs--1)',
		color: 'var(--ink)',
		backgroundImage: 'none',
		backgroundColor: 'var(--chalk)',
		border: '1px solid var(--line)',
		borderRadius: 'var(--r-ctl)',
		padding: '0.15em 0.7em',
		margin: '0',
		cursor: 'pointer',
		transition: 'background-color var(--t-1), border-color var(--t-1)',
	},
	'.cm-button:hover': { backgroundColor: 'var(--chalk-lo)', borderColor: 'var(--line-strong)' },
	'.cm-button:active': { backgroundImage: 'none', backgroundColor: 'var(--sand)' },
	'.cm-button:focus-visible': { outline: '2px solid var(--focus)', outlineOffset: '1px' },
	'.cm-search [name=close]': {
		order: '9',
		position: 'absolute',
		insetInlineEnd: 'var(--s-3)',
		top: 'var(--s-2)',
		inlineSize: '1.8em',
		blockSize: '1.8em',
		border: 'none',
		borderRadius: 'var(--r-ctl)',
		background: 'transparent',
		color: 'var(--ink-soft)',
		fontSize: 'var(--fs-1)',
		cursor: 'pointer',
	},
	'.cm-search [name=close]:hover': { backgroundColor: 'var(--chalk-lo)', color: 'var(--ink)' },
	'.cm-searchMatch': {
		backgroundColor: 'color-mix(in oklab, var(--gamboge) 26%, transparent)',
		borderRadius: '2px',
	},
	'.cm-searchMatch.cm-searchMatch-selected': {
		backgroundColor: 'color-mix(in oklab, var(--gamboge) 55%, transparent)',
	},
	'.cm-selectionMatch': {
		backgroundColor: 'color-mix(in oklab, var(--ultramarine) 10%, transparent)',
	},
	'.cm-tooltip': {
		backgroundColor: 'var(--chalk-hi)',
		color: 'var(--ink)',
		border: '1px solid var(--line)',
		borderRadius: 'var(--r-ctl)',
		boxShadow: 'var(--shadow-float)',
		fontSize: 'var(--fs--1)',
	},
});

/** 查找替换面板与其他内置文字的中文。 */
export const phrasesZh = {
	Find: '查找',
	Replace: '替换为',
	next: '下一个',
	previous: '上一个',
	all: '全部选中',
	'match case': '区分大小写',
	regexp: '正则',
	'by word': '整词',
	replace: '替换',
	'replace all': '全部替换',
	close: '关闭',
	'current match': '当前',
	'replaced $ matches': '替换了 $ 处',
	'replaced match on line $': '替换了第 $ 行的一处',
	'on line': '在第几行',
	'Go to line': '跳到行',
	go: '跳转',
	'Control character': '控制字符',
	Folded: '已折叠',
	Unfolded: '已展开',
	'Selection deleted': '已删除选中的文字',
};
