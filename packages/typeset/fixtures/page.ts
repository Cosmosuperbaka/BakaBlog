import type { Layout } from '../src/dom/layout.ts';
import { type Random, width } from './paragraph.ts';

type Styles = Partial<Record<keyof CSSStyleDeclaration, string>>;
const px = (value: string | undefined) => Number.parseFloat(value ?? '') || 0;

/**
 * 没有真实版面时的替身：按写回以后的节点、类名与行内样式，逐字算出每一行的行尾位置，
 * 规则与浏览器一致，不经过引擎内部的数据。
 */
export function page(options: { size?: number; drift?: (text: string) => number } = {}) {
	const styles = new Map<Element, Styles>();
	const size = options.size ?? 10;
	/** 页面里实际的字宽，可以故意和量宽接口给的不一样。 */
	const advance = (text: string, fontSize: number) =>
		width(text, fontSize) + (options.drift?.(text) ?? 0);
	const own = (element: Element): Styles => ({
		display: element.matches('p,div,section,li') ? 'block' : 'inline',
		fontSize: element.parentElement?.closest('p')
			? style(element.parentElement).fontSize
			: `${size}px`,
		...(element.hasAttribute('data-width') && { width: `${element.getAttribute('data-width')}px` }),
		...styles.get(element),
	});
	const style = (element: Element) =>
		({
			position: 'static',
			cssFloat: 'none',
			boxSizing: 'content-box',
			lineHeight: '20px',
			fontFamily: '"Baka Serif", serif',
			fontStyle: 'normal',
			fontWeight: '400',
			fontKerning: 'auto',
			fontVariantCaps: 'normal',
			textTransform: 'none',
			whiteSpace: 'normal',
			direction: 'ltr',
			writingMode: 'horizontal-tb',
			textIndent: '0px',
			wordSpacing: '0px',
			letterSpacing: 'normal',
			marginLeft: '0px',
			marginRight: '0px',
			marginTop: '0px',
			marginBottom: '0px',
			paddingLeft: '0px',
			paddingRight: '0px',
			borderLeftWidth: '0px',
			borderRightWidth: '0px',
			...own(element),
		}) as unknown as CSSStyleDeclaration;

	/** 走一遍段落，返回每个换行标记前那一行的宽度，最后一项是末行。 */
	function measure(paragraph: Element) {
		const ends = new Map<Element | null, number>();
		// 段首浮动用 data-width 与 data-lines 写明占多宽、挡几行。
		const float = paragraph.querySelector('[data-lines]'),
			taken = px(float?.getAttribute('data-width') ?? ''),
			lines = px(float?.getAttribute('data-lines') ?? '');
		let total = px(style(paragraph).textIndent) + (lines ? taken : 0),
			pending: number | undefined,
			started = false;
		const flush = () => {
			total += pending ?? 0;
			pending = undefined;
		};
		const close = (marker: Element | null) => {
			ends.set(marker, total);
			total = ends.size < lines ? taken : 0;
			pending = undefined;
			started = false;
		};
		function walk(node: Node, context: { fontSize: number; run?: HTMLElement }) {
			if (node instanceof Text) {
				const { run, fontSize } = context,
					letter = px(run?.style.letterSpacing),
					word = px(run?.style.wordSpacing),
					full = run?.classList.contains('bt-full');
				const words = node.data.match(/[\x21-\x7e]+|\s+|./gu) ?? [];
				for (const piece of words) {
					if (/^\s/u.test(piece)) {
						if (started) pending ??= width(' ', fontSize) + word + letter;
					} else if (!/[\u00ad\u200b]/u.test(piece)) {
						flush();
						started = true;
						total += (full ? fontSize : advance(piece, fontSize)) + letter * [...piece].length;
					}
				}
				return;
			}
			if (!(node instanceof HTMLElement)) return;
			if (node.matches('.bt-break')) {
				if (node.classList.contains('bt-hyphen')) total += width('-', context.fontSize);
				close(node);
				return;
			}
			if (node.matches('br')) {
				close(node);
				return;
			}
			const computed = style(node);
			if (computed.display === 'none' || node === float) return;
			if (node.matches('img')) {
				flush();
				started = true;
				total += px(node.getAttribute('width') ?? '');
				return;
			}
			// 行内盒的边缘不会被折叠，前面待定的空格要先落下来。
			const before = px(node.style.marginInlineStart) + px(computed.paddingLeft);
			if (before && started) flush();
			total += before;
			for (const child of node.childNodes)
				walk(child, {
					fontSize: px(computed.fontSize),
					...(node.matches('.bt-run') ? { run: node } : context.run && { run: context.run }),
				});
			total += px(computed.paddingRight);
		}
		for (const child of paragraph.childNodes)
			walk(child, { fontSize: px(style(paragraph).fontSize) });
		close(null);
		return ends;
	}

	const layout: Layout = {
		style,
		box: () => ({ left: 0, top: 0, width: 0, height: 20 }),
		atomWidth: (element) => px(element.getAttribute('width') ?? ''),
		font: ({ font }) => ({ id: font, measure: width }),
		fullWidth: () => '“”‘’—',
		textWidths: (spans) =>
			spans.map(({ node, start, end }) =>
				advance(node.data.slice(start, end), px(style(node.parentElement as Element).fontSize)),
			),
		lineStarts: (items) =>
			items.map(({ float, count }) =>
				Array.from({ length: count }, (_, line) =>
					line < px(float.getAttribute('data-lines') ?? '')
						? px(float.getAttribute('data-width') ?? '')
						: 0,
				),
			),
		lineEnd: (marker) => {
			const paragraph = marker.closest('[data-bt]') as Element,
				end = measure(paragraph).get(marker) ?? Number.NaN,
				{ textAlign, width: full } = style(paragraph);
			const spare = px(full) - end;
			return end + (textAlign === 'center' ? spare / 2 : textAlign === 'right' ? spare : 0);
		},
		forget: () => undefined,
	};
	return { layout, styles, measure };
}

const phrases = [
	'水位',
	'的',
	'一盏灯',
	'河',
	'，',
	'。',
	'“',
	'”',
	'（',
	'）',
	'——',
	' ',
	' word ',
	'river',
	'15',
];
/** 随机段落的 HTML：行内元素随机嵌套，文字节点随机切开。 */
export function markup({ next, int, pick }: Random, depth = 0): string {
	let html = '';
	for (let i = 0; i < 3 + int(8); i++) {
		const kind = next();
		if (kind < 0.7 || depth > 2) html += pick(phrases);
		else if (kind < 0.75) html += '<img width="12">';
		else if (kind < 0.78) html += '<br>';
		else {
			const tag = pick(['em', 'strong', 'a', 'span']);
			html += `<${tag}>${markup({ next, int, pick }, depth + 1)}</${tag}>`;
		}
	}
	return html;
}
