import type { FontSource } from '../model.ts';
import { split } from './split.ts';

/** 量宽所需的全部字体条件。画布不继承页面样式，逐项从计算样式抄过去。 */
export interface FontKey {
	font: string;
	lang: string;
	kerning: string;
	caps: string;
	transform: string;
}

/** 文字节点里的一段。 */
export interface TextSpan {
	node: Text;
	start: number;
	end: number;
}

/** 页面几何的唯一入口，测试里可以整个替换。 */
export interface Layout {
	style(element: Element): CSSStyleDeclaration;
	box(element: Element): Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;
	/** 行内元素可能已经折行，按各段外框相加。 */
	atomWidth(element: Element): number;
	font(key: FontKey): FontSource;
	/** 字体能换成全宽字形的弯引号与破折号。 */
	fullWidth(key: FontKey): string;
	/** 各段文字在页面里的实际宽度。同一节点里的几段要按先后排列，不能重叠。 */
	textWidths(spans: readonly TextSpan[]): number[];
	/** 段首浮动后面，前 count 行各自从哪里开始。 */
	lineStarts(items: readonly { element: Element; float: Element; count: number }[]): number[][];
	/** 换行标记所在行的行尾位置。 */
	lineEnd(marker: Element): number;
	/** 页面字体变了，丢掉按旧字体量出来的结论。 */
	forget(): void;
}

const strong = /[\p{L}--\p{Script=Common}]/v;
/**
 * 数字和破折号自身没有文种，取哪个字形要看上下文，各家画布与页面又各有各的判法。
 * 每种字体先在页面里量一次样本，挑出和页面最接近的垫字，量宽时垫在前面再减掉。
 * 垫字后面跟一个零宽连接符，免得它和被量的字之间产生字偶。
 */
const leads = ['', 'n\u200d', '中\u200d'];
const samples = ['—', '0123456789'];
const convertible = '—“”‘’';

function transformed(text: string, transform: string, lang: string) {
	if (transform === 'uppercase') return text.toLocaleUpperCase(lang || undefined);
	if (transform === 'lowercase') return text.toLocaleLowerCase(lang || undefined);
	if (transform === 'capitalize')
		return text.replace(/(^|[^\p{L}\p{N}])(\p{L})/gu, (_, before: string, letter: string) =>
			before.concat(letter.toLocaleUpperCase(lang || undefined)),
		);
	return text;
}

export function browserLayout(): Layout {
	const canvas = document.createElement('canvas').getContext('2d');
	const fonts = new Map<string, FontSource>();
	const shapes = new Map<string, { lead: string; fullWidth: string }>();
	let current: FontKey | undefined;
	let keeps: boolean | undefined;
	function width(key: FontKey, text: string) {
		if (!canvas) return NaN;
		// 改字体条件比量宽本身慢得多，和上次相同就不动。
		if (key === current) return canvas.measureText(text).width;
		current = key;
		canvas.font = key.font;
		canvas.fontKerning = key.kerning as CanvasFontKerning;
		canvas.fontVariantCaps = key.caps as CanvasFontVariantCaps;
		(canvas as CanvasRenderingContext2D & { lang?: string }).lang = key.lang;
		return canvas.measureText(text).width;
	}
	const padded = (key: FontKey, lead: string, text: string) =>
		width(key, lead + text) - (lead ? width(key, lead) : 0);
	function shape(key: FontKey) {
		const id = Object.values(key).join(' / ');
		let result = shapes.get(id);
		if (result) return result;
		const box = document.createElement('div');
		box.lang = key.lang;
		box.style.cssText = 'all:initial;position:absolute;visibility:hidden;white-space:pre';
		box.style.font = key.font;
		const add = (text: string) => {
			const span = document.createElement('span');
			span.textContent = text;
			box.append(span);
			return span;
		};
		const plain = samples.map(add);
		const full = [...convertible].map((char) => {
			// 破折号总是成对包起来，按对检查。
			const span = add(char === '—' ? '——' : char);
			span.style.fontVariantEastAsian = 'full-width';
			return span;
		});
		document.body.append(box);
		const measured = (span: Element) => span.getBoundingClientRect().width;
		const actual = plain.map(measured),
			size = Number.parseFloat(getComputedStyle(box).fontSize);
		let best = Infinity,
			lead = '';
		for (const candidate of leads) {
			const error = samples.reduce(
				(sum, text, i) => sum + Math.abs(padded(key, candidate, text) - (actual[i] ?? 0)),
				0,
			);
			if (error < best - 0.05) {
				best = error;
				lead = candidate;
			}
		}
		result = {
			lead,
			fullWidth: [...convertible]
				.filter((char, i) => {
					const expected = char === '—' ? size * 2 : size;
					return Math.abs(measured(full[i] as Element) - expected) <= size * 0.02;
				})
				.join(''),
		};
		box.remove();
		shapes.set(id, result);
		return result;
	}
	function font(key: FontKey): FontSource {
		const id = Object.values(key).join(' / ');
		let source = fonts.get(id);
		if (source) return source;
		source = {
			id,
			measure(value) {
				const text = transformed(value, key.transform, key.lang);
				return strong.test(text) ? width(key, text) : padded(key, shape(key).lead, text);
			},
		};
		fonts.set(id, source);
		return source;
	}
	/** 有的浏览器在换行前留着那个本该收掉的空格，换行标记因此偏右。 */
	function keepsSpace() {
		if (keeps !== undefined) return keeps;
		const box = document.createElement('div');
		box.style.cssText = 'all:initial;position:absolute;visibility:hidden;white-space:nowrap';
		const [word, end] = ['x', '\n'].map((text) => {
			const span = document.createElement('span');
			span.textContent = text;
			return span;
		}) as [HTMLElement, HTMLElement];
		end.style.whiteSpace = 'pre';
		box.append(word, ' ', end);
		document.body.append(box);
		keeps = (end.getClientRects()[0]?.left ?? 0) - word.getBoundingClientRect().right > 1;
		box.remove();
		return keeps;
	}
	return {
		style: (element) => getComputedStyle(element),
		box: (element) => element.getBoundingClientRect(),
		atomWidth: (element) =>
			[...element.getClientRects()].reduce((sum, rect) => sum + rect.width, 0),
		font,
		fullWidth: (key) => shape(key).fullWidth,
		textWidths(spans) {
			// WebKit 只对完整的文字节点给出带小数的外框，节点里的一段会取整到整像素。
			// 所以先逐段拆开，一起量完再接回去。
			const undo: (() => void)[] = [];
			const nodes = spans
				.toReversed()
				.map(({ node, start, end }) => {
					if (end < node.length) split(node, end, undo);
					return start ? split(node, start, undo) : node;
				})
				.reverse();
			const range = document.createRange();
			const widths = nodes.map((node) => {
				range.selectNodeContents(node);
				return range.getBoundingClientRect().width;
			});
			for (const restore of undo.reverse()) restore();
			return widths;
		},
		lineStarts(items) {
			// 浮动挡住几行要看浏览器怎么累加行高，差一丝就是一整行，算不准。在浮动后面插一串
			// 换行标记，每个标记独占一行，它的左缘就是那一行的起点。
			const undo: (() => void)[] = [];
			const stacks = items.map(({ element, float, count }) => {
				const markers = Array.from({ length: count }, () => {
					const marker = document.createElement('span');
					marker.className = 'bt-break';
					return marker;
				});
				const classes = element.getAttribute('class');
				element.classList.add('bt-set');
				float.after(...markers);
				undo.push(() => {
					for (const marker of markers) marker.remove();
					if (classes === null) element.removeAttribute('class');
					else element.setAttribute('class', classes);
				});
				return markers;
			});
			const starts = stacks.map((markers) =>
				markers.map((marker) => marker.getClientRects()[0]?.left ?? NaN),
			);
			for (const restore of undo) restore();
			return starts;
		},
		lineEnd(marker) {
			// 换行之后的内容属于下一行，只看第一段。
			const [first] = marker.getClientRects();
			if (!first) return NaN;
			if (!keepsSpace()) return first.right;
			let before: Node | null = marker.previousSibling;
			while (before?.lastChild) before = before.lastChild;
			if (!(before instanceof Text) || !/[ \t\r\n\f]$/u.test(before.data)) return first.right;
			const range = document.createRange();
			range.setStart(before, before.data.replace(/[ \t\r\n\f]+$/u, '').length);
			range.setEnd(before, before.length);
			return first.right - range.getBoundingClientRect().width;
		},
		forget: () => shapes.clear(),
	};
}
