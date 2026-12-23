import type { Fragment, Mode } from '../model.ts';
import type { FontKey, Layout } from './layout.ts';

export interface Source {
	fragments: Fragment[];
	/** 与片段一一对应的节点。 */
	nodes: ChildNode[];
	/** 段首的左浮动，例如首字下沉。 */
	float?: HTMLElement;
}
/** 引擎排不了的结构。这些段落保持浏览器原来的排法。 */
export type SkipReason =
	| 'empty'
	| 'display'
	| 'direction'
	| 'white-space'
	| 'block-child'
	| 'float'
	| 'narrow'
	/** 写回后怎么都对不齐，多半是旁边有引擎不知道的东西，已经还原。 */
	| 'mismatch';

const pixels = (value: string) => Number.parseFloat(value) || 0;
export const startEdge = (style: CSSStyleDeclaration) =>
	pixels(style.paddingLeft) + pixels(style.borderLeftWidth);
export const endEdge = (style: CSSStyleDeclaration) =>
	pixels(style.paddingRight) + pixels(style.borderRightWidth);

/** 内容盒宽度。取计算样式而不是外框，祖先的缩放动画不会影响结果。 */
export function contentWidth(style: CSSStyleDeclaration) {
	const width = pixels(style.width);
	return style.boxSizing === 'border-box' ? width - startEdge(style) - endEdge(style) : width;
}

export interface Frame {
	/** 逐行可用宽度，末值重复。 */
	widths: number[];
	/** 逐行起点离内容盒左缘的距离，末值重复。 */
	starts: number[];
}

/** 估计段首浮动最多挡住几行，多估两行，量的时候宁多勿少。 */
export function beside(layout: Layout, style: CSSStyleDeclaration, float: HTMLElement) {
	const leading = pixels(style.lineHeight) || pixels(style.fontSize) * 1.2;
	const { marginTop, marginBottom } = layout.style(float);
	return Math.ceil((float.offsetHeight + pixels(marginTop) + pixels(marginBottom)) / leading) + 2;
}

/** 首行缩进与浮动占掉的宽度。beside 是浮动旁边逐行实测的起点（含缩进），再往下都是整行宽。 */
export function frame(
	style: CSSStyleDeclaration,
	width: number,
	beside: readonly number[] = [],
): Frame | undefined {
	const indent = pixels(style.textIndent) * (style.textIndent.endsWith('%') ? width / 100 : 1);
	const last = beside.findLastIndex((start, line) => start > (line ? 0 : indent) + 0.01);
	const starts = last < 0 ? (indent ? [indent, 0] : [0]) : [...beside.slice(0, last + 1), 0];
	// 浮动旁边的行只要超宽一丝，就会被整行推到浮动下方，所以留出取整误差。
	const widths = starts.map((start, line) => width - start - (line <= last ? 0.25 : 0));
	return widths.every((value) => value > 0 && Number.isFinite(value))
		? { widths, starts }
		: undefined;
}

function language(element: Element): string {
	const ancestor = element.closest('[lang]');
	if (ancestor) return ancestor.getAttribute('lang') ?? '';
	const root = element.getRootNode();
	return root instanceof ShadowRoot ? language(root.host) : '';
}

const replaced =
	'img,svg,video,canvas,audio,iframe,object,embed,math,ruby,input,select,textarea,button,meter,progress';

export function readSource(
	element: HTMLElement,
	style: CSSStyleDeclaration,
	layout: Layout,
	atoms = '',
): Source | SkipReason {
	const solid = atoms ? `${replaced},${atoms}` : replaced;
	if (!/^(?:block|list-item|flow-root|table-cell|table-caption|inline-block)$/u.test(style.display))
		return 'display';
	if (style.direction !== 'ltr' || style.writingMode !== 'horizontal-tb') return 'direction';
	const source: Source = { fragments: [], nodes: [] };
	let text = '',
		nowrap = 0;
	function add(node: ChildNode, piece: Fragment) {
		source.nodes.push(node);
		source.fragments.push(piece);
	}
	function visit(
		parent: Element,
		computed: CSSStyleDeclaration,
		context: { code: boolean; nowrap: number; lang: string },
	): SkipReason | undefined {
		// 引擎自己会给段落加上 nowrap，但读取总在还原之后，所以段落本身不折行就是页面的意思。
		if (computed.whiteSpace === 'nowrap' && parent !== element) context.nowrap ||= ++nowrap;
		else if (computed.whiteSpace !== 'normal') return 'white-space';
		const key: FontKey = {
			font: `${computed.fontStyle} ${computed.fontWeight} ${computed.fontSize} ${computed.fontFamily}`,
			lang: context.lang,
			kerning: computed.fontKerning || 'auto',
			caps: computed.fontVariantCaps || 'normal',
			transform: computed.textTransform || 'none',
		};
		const font = layout.font(key),
			size = pixels(computed.fontSize),
			tracking = pixels(computed.letterSpacing),
			spacing = pixels(computed.wordSpacing);
		for (const node of parent.childNodes) {
			if (node instanceof Text) {
				if (!node.length) continue;
				text += node.data;
				add(node, {
					kind: 'text',
					text: node.data,
					size,
					font,
					lang: context.lang,
					...(context.code && { code: true }),
					...(context.nowrap && { nowrap: context.nowrap }),
					...(tracking && { tracking }),
					...(spacing && { spacing }),
					get fullWidth() {
						return layout.fullWidth(key);
					},
				});
				continue;
			}
			if (!(node instanceof Element)) continue;
			const child = layout.style(node);
			if (child.display === 'none') continue;
			if (child.cssFloat !== 'none' && child.position !== 'absolute') {
				if (
					parent !== element ||
					source.float ||
					text.trim() ||
					source.fragments.some(({ kind }) => kind !== 'text') ||
					!['left', 'inline-start'].includes(child.cssFloat)
				)
					return 'float';
				source.float = node as HTMLElement;
				continue;
			}
			// 脱离文档流的元素不占行宽。
			if (child.position === 'absolute' || child.position === 'fixed') continue;
			if (node.matches('br')) {
				add(node, { kind: 'break' });
				continue;
			}
			if (node.matches('wbr')) {
				add(node, { kind: 'opportunity' });
				continue;
			}
			const start = pixels(child.marginLeft),
				end = pixels(child.marginRight),
				attachPrevious =
					node.matches('sup') && !!node.querySelector('a[data-footnote-ref],a[role="doc-noteref"]');
			if (attachPrevious || node.matches(solid) || /^inline-|^ruby/u.test(child.display)) {
				text += '\ufffc';
				add(node, {
					kind: 'atom',
					width: Math.max(0, layout.atomWidth(node) + start + end),
					...(attachPrevious && { attachPrevious }),
				});
				continue;
			}
			const inner = {
				code: context.code || node.matches('code,kbd,samp'),
				nowrap: context.nowrap,
				lang: node.getAttribute('lang') ?? context.lang,
			};
			if (child.display === 'contents') {
				const reason = visit(node, child, inner);
				if (reason) return reason;
				continue;
			}
			if (child.display !== 'inline') return 'block-child';
			const barrier = inner.code || startEdge(child) + endEdge(child) > 0;
			add(node, { kind: 'edge', side: 'start', width: start + startEdge(child), barrier });
			const reason = visit(node, child, inner);
			if (reason) return reason;
			add(node, { kind: 'edge', side: 'end', width: end + endEdge(child), barrier });
		}
	}
	const reason = visit(element, style, {
		code: element.matches('code,kbd,samp'),
		nowrap: 0,
		lang: language(element),
	});
	return reason ?? (text.trim() ? source : 'empty');
}

/** 每行在行框里靠哪边。两端对齐也算靠左：引擎的每一行都以换行标记收尾，浏览器不会再拉伸它。 */
export type Align = 'start' | 'center' | 'end';
export function alignOf({ textAlign }: CSSStyleDeclaration): Align {
	if (/center$/u.test(textAlign)) return 'center';
	return /right$|^end$/u.test(textAlign) ? 'end' : 'start';
}

/** 段落自己用 data-typeset 指定的排法。 */
export function modeOf(element: HTMLElement): Mode | undefined {
	const value = element.dataset.typeset;
	return value === 'justify' || value === 'ragged' || value === 'balance' ? value : undefined;
}
