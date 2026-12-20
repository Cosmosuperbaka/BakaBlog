/**
 * 代码高亮的配色，交给渲染器的 `createRenderer({ themes })`。
 *
 * 像两色套印的书页：墨是正文，朱红是关键字，松绿是字符串，注释用淡墨斜体，其余只给很收敛的深色。
 * 底色必须与令牌里的 `--paper-code` 一致，测试会核对，并核对每种颜色与底色的对比度。
 * 只有注释用斜体，因为 Courier Prime 自带斜体字面；别的角色不设 fontStyle，全站不合成字形。
 * 强调行、增删行的底纹画在 prose.css 里，不由主题负责。
 */
import type { RenderOptions } from '@bakablog/markdown/render';

type Theme = NonNullable<RenderOptions['themes']>['light'];

interface Palette {
	/** 代码纸，与令牌 `--paper-code` 同值。 */
	background: string;
	/** 墨：变量、参数与没有归类的代码。 */
	foreground: string;
	/** 淡墨：注释。 */
	comment: string;
	/** 朱红：关键字、存储类型、删除行。 */
	keyword: string;
	/** 松绿：字符串、新增行。 */
	string: string;
	/** 函数名、Markdown 标题：与正文同墨，靠位置就认得出来。 */
	func: string;
	/** 黛蓝：类型、类名、HTML 标签、diff 的区段号。 */
	type: string;
	/** 赭：数字、布尔值与常量。 */
	number: string;
	/** 绛紫：正则、转义字符、修改行。 */
	regex: string;
	/** 标点与运算符。 */
	punctuation: string;
	/** 属性名与对象键。 */
	property: string;
}

const day: Palette = {
	background: '#fbf8f1',
	foreground: '#1b1a17',
	comment: '#5f594e',
	keyword: '#b03018',
	string: '#2f5d50',
	func: '#1b1a17',
	type: '#2e4f6e',
	number: '#80560c',
	regex: '#7a3b62',
	punctuation: '#4a453c',
	property: '#3a362f',
};

const night: Palette = {
	background: '#1d1a15',
	foreground: '#e9e2d5',
	comment: '#aca393',
	keyword: '#e5775f',
	string: '#93c2af',
	func: '#e9e2d5',
	type: '#9dbbd6',
	number: '#d8ae63',
	regex: '#d3a0c0',
	punctuation: '#bfb6a6',
	property: '#d2c9ba',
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

function theme(name: string, type: 'light' | 'dark', palette: Palette): Theme {
	const rules = Object.entries(scopes).map(([role, scope]) => ({
		scope: [...scope],
		settings: {
			foreground: palette[role as keyof typeof scopes],
			...(role === 'comment' && { fontStyle: 'italic' }),
		},
	}));
	return {
		name,
		type,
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

export const light = theme('paper-day', 'light', day);
export const dark = theme('paper-night', 'dark', night);
