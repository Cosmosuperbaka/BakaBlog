import type { FontTable } from './font.ts';

export interface FontSource {
	/** 同一标识代表相同的字体栈、字重与塑形特性。 */
	id: string;
	tables: readonly FontTable[];
	/** 用指定字号测整串，返回 px。紧急拆词假设同一串文字在字素边界处的前缀宽度单调不减。 */
	measure(text: string, size: number): number;
}
export interface TextFragment {
	kind: 'text';
	text: string;
	size: number;
	font: FontSource;
	/** 字体能用 fwid 生成全宽弯引号与间隔号；需结合语境决定是否启用。 */
	fullWidth?: boolean;
	code?: boolean;
}
export type Fragment =
	| TextFragment
	| { kind: 'atom'; width: number; attachPrevious?: boolean }
	| { kind: 'edge'; side: 'start' | 'end'; width: number; barrier: boolean }
	| { kind: 'break' };

/** 片段从零计数。文本内偏移用 UTF-16；非文本片段占一个虚拟码元。末端用 (片段数, 0)。 */
export interface Position {
	fragment: number;
	offset: number;
}
export interface Span {
	start: Position;
	end: Position;
}
export type Tiers = [number, number, number, number];
export interface Parameters {
	/** 中西间距的设计值、下限（按中文一侧的 em），以及西文词距下限（按空格的 em）。 */
	mixedGap: number;
	mixedMin: number;
	wordMin: number;
	/** 开始夹注在行首时是否默认收左半，包括段落首行。 */
	trimOpening: boolean;
	/** 控制句末点号的全部挤压，包括相邻标点与行尾削半。 */
	shrinkStops: boolean;
	/** 可行性及普通断点判断的像素容差。 */
	tolerance: number;
	/** 每行基价与各档每收一个参考 em 的代价。 */
	lineCost: number;
	compression: readonly [number, number, number, number];
	/** 非末行每份空余按 em 计算，三次方乘此权重。 */
	stretch: number;
	/** 无法均排时没有伸展份额，空余作为一个完整的行尾缺口计价。 */
	allowStretch: boolean;
	/** 达到此单份空余（em）为松行；松行与挤压行相邻时加 jump。 */
	looseAt: number;
	jump: number;
	/** 在成对破折号或省略号前断开。 */
	dashStart: number;
	/** 数字与后续汉字分行。 */
	digitHan: number;
	/** 正文、标题在网址或连字符词的分隔符后断开的罚分。 */
	separatorBreak: number;
	/** 行内代码在分隔符后断开的罚分。 */
	codeBreak: number;
	/** 超长西文词逐字素应急断开的每次罚分。 */
	emergency: number;
	/** 已折行的小段末行至多剩一个非标点字素。 */
	orphan: number;
	/** 均衡模式中偏离目标宽度一个 em 的平方代价、非标点断点与非分词边界的罚分。 */
	balance: number;
	nonPunctuation: number;
	insideWord: number;
}
export const defaults: Readonly<Parameters> = {
	mixedGap: 0.25,
	mixedMin: 0.125,
	wordMin: 0.25,
	trimOpening: true,
	shrinkStops: true,
	tolerance: 0.02,
	lineCost: 1,
	compression: [1, 4, 12, 36],
	stretch: 512,
	allowStretch: true,
	looseAt: 0.125,
	jump: 3,
	dashStart: 8,
	digitHan: 2,
	separatorBreak: 6,
	codeBreak: 12,
	emergency: 100000,
	orphan: 80,
	balance: 0.5,
	nonPunctuation: 1.5,
	insideWord: 6,
};
export interface PrepareOptions {
	parameters?: Partial<Parameters>;
	/** 默认使用 Intl.Segmenter。缺少原生支持且未注入字素切分器时抛错。 */
	segmenter?: Pick<Intl.Segmenter, 'segment'>;
	/** 均衡模式建议的词尾位置；省略时关闭分词罚分。 */
	wordEnds?: readonly Position[];
	/** 可跨段共享；字体加载或更换后丢弃。 */
	measureCache?: Map<string, Map<string, number>>;
	/** 代价换算用的参考字号，默认取首个文字片段字号，无文字时取 16。 */
	em?: number;
}
export interface LayoutOptions {
	/** 前几行可变，末值重复；遇到原有换行仍按物理行号取宽。 */
	widths: number | readonly number[];
	mode?: 'justify' | 'balance';
}
export interface Adjustment extends Span {
	/** insert 指向承载补距的前一个完整字素，和原有空格一样调右侧字距。 */
	kind: 'full-width' | 'punctuation' | 'space' | 'insert';
	side: 'left' | 'right';
	/** 相对字体自然宽度的差值；全宽特性直接由字形实现，不能再叠加 delta。 */
	delta: number;
	reason: 'context' | 'adjacent' | 'line-start' | 'line-end' | 'mixed' | 'compression';
	tier: 0 | 1 | 2 | 3 | 4;
}
export interface Costs {
	base: number;
	compression: number;
	stretch: number;
	breakpoint: number;
	jump: number;
	orphan: number;
	balance: number;
}
export interface Line extends Span {
	break: 'soft' | 'forced' | 'source' | 'end';
	/** 折叠及去除行缘空白后，原字形、原词距与元素边的总宽度（px）。 */
	intrinsic: number;
	/** 自然宽度已包含默认挤压与中西间距；used 为四档调整后的宽度。 */
	natural: number;
	available: number;
	used: number;
	compression: Tiers;
	slack: number;
	slots: number;
	perSlot: number;
	/** 容差内记 0，此时 used 仍可能略大于 available；实际超出量看 used − available。 */
	overflow: number;
	orphan: boolean;
	costs: Costs;
	rules: string[];
	adjustments: Adjustment[];
}
export interface Plan {
	fragments: readonly Fragment[];
	lines: Line[];
	cost: number;
	/** 松紧离散为每份净伸缩量的总体标准差（px），maxPerSlot 仅计实际均排的行，tierLines 按物理行计数。 */
	quality: {
		tightnessDeviation: number;
		maxPerSlot: number;
		tierLines: Tiers;
		tierSites: Tiers;
		orphans: number;
	};
}
