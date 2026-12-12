/**
 * 代码高亮的配色，交给渲染器的 `createRenderer({ themes })`。
 *
 * 全部代码块日夜都落在绀纸上，所以两套都是深底配色，颜色取矿物颜料的亮色：
 * 朱砂是关键字，石绿是字符串，泥金是函数，白群是类型与标签，珊瑚是数与常量，藤黄是正则与转义。
 * 夜间整体压暗一点、收一点艳度，免得在暗纸上刺眼。底色必须与令牌里的 `--indigo-paper` 一致，
 * 测试会核对，并核对每种颜色与底色的对比度。全站不合成粗体与斜体，所以这里不设 fontStyle。
 * 强调行、增删行的底纹画在 prose.css 里，不由主题负责。
 */
import type { RenderOptions } from '@bakablog/markdown/render';

type Theme = NonNullable<RenderOptions['themes']>['light'];

interface Palette {
	/** 绀纸，与令牌 `--indigo-paper` 同值。 */
	background: string;
	/** 胡粉色的字：变量、参数与没有归类的代码。 */
	foreground: string;
	/** 比代码淡，但仍然读得清。 */
	comment: string;
	/** 朱砂：关键字、存储类型、删除行。 */
	keyword: string;
	/** 石绿：字符串、新增行。 */
	string: string;
	/** 泥金：函数名、Markdown 标题。 */
	func: string;
	/** 白群：类型、类名、HTML 标签、diff 的区段号。 */
	type: string;
	/** 珊瑚：数字、布尔值与常量。 */
	number: string;
	/** 藤黄：正则、转义字符、修改行。 */
	regex: string;
	/** 淡群青：标点与运算符。 */
	punctuation: string;
	/** 属性名与对象键：比正文略冷，与变量区分开。 */
	property: string;
}

const day: Palette = {
	background: '#1b2856',
	foreground: '#ece4cc',
	comment: '#8e9ac4',
	keyword: '#f09a84',
	string: '#8fd3b1',
	func: '#ebd089',
	type: '#9fc6e9',
	number: '#f4a8b0',
	regex: '#f0c46c',
	punctuation: '#a7b2d6',
	property: '#cfd6ee',
};

const night: Palette = {
	background: '#121a38',
	foreground: '#dcd6c6',
	comment: '#7f8bb3',
	keyword: '#e48f79',
	string: '#80c3a2',
	func: '#d9c17c',
	type: '#8fb6d9',
	number: '#e49aa3',
	regex: '#ddb463',
	punctuation: '#97a2c6',
	property: '#bfc6df',
};

/** 每种角色覆盖的 TextMate 作用域。更长的作用域优先，所以 `keyword.operator.new` 能压过 `keyword.operator`。 */
const scopes: Record<Exclude<keyof Palette, 'background'>, readonly string[]> = {
	foreground: [
		'variable',
		'variable.parameter',
		'variable.other',
		'variable.other.readwrite',
		'meta.embedded',
		'markup.bold',
		'markup.italic',
		'markup.quote',
	],
	comment: [
		'comment',
		'punctuation.definition.comment',
		'string.comment',
		'meta.diff.header',
		'meta.diff.index',
		'meta.diff.header.from-file',
		'meta.diff.header.to-file',
	],
	keyword: [
		'keyword',
		'keyword.control',
		'keyword.operator.new',
		'keyword.operator.expression',
		'keyword.operator.word',
		'keyword.operator.logical.python',
		'storage',
		'storage.type',
		'storage.modifier',
		'variable.language',
		'support.type.primitive',
		'markup.deleted',
		'punctuation.definition.deleted',
		'invalid',
	],
	string: [
		'string',
		'string.quoted',
		'string.template',
		'punctuation.definition.string',
		'markup.inline.raw',
		'markup.raw',
		'markup.inserted',
		'punctuation.definition.inserted',
	],
	func: [
		'entity.name.function',
		'support.function',
		'variable.function',
		'meta.function-call.generic',
		'entity.name.function.macro',
		'entity.name.function.decorator',
		'markup.heading',
		'entity.name.section',
	],
	type: [
		'entity.name.type',
		'entity.name.class',
		'entity.name.namespace',
		'entity.other.inherited-class',
		'support.type',
		'support.class',
		'entity.name.tag',
		'entity.other.attribute-name.class.css',
		'entity.other.attribute-name.id.css',
		'meta.diff.range',
		'punctuation.definition.range.diff',
		'markup.underline.link',
	],
	number: [
		'constant',
		'constant.numeric',
		'constant.language',
		'constant.other',
		'support.constant',
		'keyword.other.unit',
		'constant.other.color',
	],
	regex: [
		'string.regexp',
		'constant.character',
		'constant.character.escape',
		'constant.other.character-class',
		'markup.changed',
		'punctuation.definition.changed',
	],
	punctuation: [
		'punctuation',
		'keyword.operator',
		'meta.brace',
		'punctuation.definition.tag',
		'punctuation.separator',
		'punctuation.terminator',
		'punctuation.accessor',
	],
	property: [
		'variable.other.property',
		'variable.other.object.property',
		'support.variable.property',
		'meta.object-literal.key',
		'support.type.property-name',
		'entity.other.attribute-name',
		'entity.name.tag.yaml',
		'variable.other.constant.property',
	],
};

function theme(name: string, palette: Palette): Theme {
	const rules = Object.entries(scopes).map(([role, scope]) => ({
		scope: [...scope],
		settings: { foreground: palette[role as keyof typeof scopes] },
	}));
	return {
		name,
		type: 'dark',
		fg: palette.foreground,
		bg: palette.background,
		colors: {
			'editor.background': palette.background,
			'editor.foreground': palette.foreground,
		},
		settings: [
			{ settings: { foreground: palette.foreground, background: palette.background } },
			...rules,
		],
	};
}

export const light = theme('garden-day', day);
export const dark = theme('garden-night', night);
