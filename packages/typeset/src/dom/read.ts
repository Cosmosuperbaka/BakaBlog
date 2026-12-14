import type { FontTable } from '../font.ts';
import type { Fragment, Position } from '../model.ts';
import type { Layout } from './layout.ts';

export type Fonts = Readonly<Record<string, FontTable>>;
export interface Source {
	fragments: Fragment[];
	nodes: ChildNode[];
	atoms: Element[];
	paired: Set<number>;
	float?: Element;
	mode: 'balance' | 'justify';
	wordEnds?: Position[];
}

const pixels = (value: string) => Number.parseFloat(value) || 0;
const positive = (value: number) => value > 0 && Number.isFinite(value);
const left = (style: CSSStyleDeclaration) =>
	pixels(style.paddingLeft) + pixels(style.borderLeftWidth);
const right = (style: CSSStyleDeclaration) =>
	pixels(style.paddingRight) + pixels(style.borderRightWidth);

export function contentWidth(layout: Layout, element: HTMLElement, style: CSSStyleDeclaration) {
	return layout.box(element).width - left(style) - right(style);
}

export function geometry(
	layout: Layout,
	style: CSSStyleDeclaration,
	width: number,
	float?: Element,
) {
	const leading = pixels(style.lineHeight) || pixels(style.fontSize) * 1.2;
	const indent = pixels(style.textIndent) * (style.textIndent.endsWith('%') ? width / 100 : 1);
	const widths: number[] = [];
	if (float) {
		const margins = layout.style(float);
		const box = layout.box(float);
		const taken = box.width + pixels(margins.marginLeft) + pixels(margins.marginRight);
		const height = box.height + pixels(margins.marginTop) + pixels(margins.marginBottom);
		if (!positive(leading) || !positive(height) || !positive(width - taken)) return;
		for (let line = 0; line < Math.ceil(height / leading); line++) widths.push(width - taken);
	}
	if (!widths.length && indent) widths.push(width);
	widths.push(width);
	widths[0] = (widths[0] ?? 0) - indent;
	if (widths.every(positive)) return { widths, leading };
}

function allowed(style: CSSStyleDeclaration) {
	return (
		style.visibility !== 'hidden' &&
		style.visibility !== 'collapse' &&
		style.contentVisibility !== 'hidden' &&
		!pixels(style.letterSpacing) &&
		!pixels(style.wordSpacing) &&
		style.textTransform === 'none' &&
		style.whiteSpace === 'normal' &&
		style.direction === 'ltr' &&
		style.writingMode === 'horizontal-tb' &&
		positive(pixels(style.fontSize))
	);
}

function language(element: Element): string {
	const ancestor = element.closest('[lang]');
	if (ancestor) return ancestor.getAttribute('lang') ?? '';
	const root = element.getRootNode();
	return root instanceof ShadowRoot ? language(root.host) : '';
}

let words: Intl.Segmenter | undefined;
function wordEnds(fragments: Fragment[]) {
	words ??= new Intl.Segmenter('zh', { granularity: 'word' });
	const ends: Position[] = [];
	let text = '';
	const offsets = fragments.map((piece) => {
		const start = text.length;
		if (piece.kind === 'text') text += piece.text;
		else if (piece.kind !== 'edge') text += '\n';
		return start;
	});
	let fragment = 0;
	for (const { index, segment } of words.segment(text)) {
		const end = index + segment.length;
		while ((offsets[fragment + 1] ?? Infinity) < end) fragment++;
		ends.push({ fragment, offset: end - (offsets[fragment] ?? 0) });
	}
	return ends;
}

export function readSource(
	element: HTMLElement,
	style: CSSStyleDeclaration,
	layout: Layout,
	fonts: Fonts,
	full: ReadonlySet<string>,
	paired?: ReadonlySet<string>,
) {
	if (!/^(block|list-item|flow-root|table-cell|inline-block)$/u.test(style.display)) return;
	const fragments: Fragment[] = [];
	const nodes: ChildNode[] = [];
	const source: Source = {
		fragments,
		nodes,
		atoms: [],
		paired: new Set(),
		mode: element.dataset.typeset === 'balance' ? 'balance' : 'justify',
	};
	let text = '';
	function add(node: ChildNode, piece: Fragment) {
		nodes.push(node);
		fragments.push(piece);
	}
	function visit(parent: Element, computed: CSSStyleDeclaration, code: boolean): boolean {
		const lang = parent === element ? language(element) : parent.getAttribute('lang');
		if (!allowed(computed) || (lang && !/^(zh|ja)(-|$)/iu.test(lang))) return false;
		const id = `${computed.fontStyle} ${computed.fontWeight} ${computed.fontSize} ${computed.fontFamily}`;
		const families = computed.fontFamily
			.split(',')
			.map((name) => name.trim().replace(/^['"]|['"]$/gu, ''))
			.filter((name) => Object.hasOwn(fonts, name));
		const tables = families.flatMap((name) => fonts[name] ?? []);
		const font = { id, tables, measure: (value: string) => layout.measure(id, value) };
		for (const node of parent.childNodes) {
			if (node instanceof Text) {
				if (!node.length) continue;
				text += node.data;
				if (paired?.has(families[0] ?? '')) source.paired.add(fragments.length);
				add(node, {
					kind: 'text',
					text: node.data,
					code,
					font,
					size: pixels(computed.fontSize),
					fullWidth: full.has(families[0] ?? ''),
				});
			} else if (node instanceof Element) {
				const child = layout.style(node);
				if (child.display === 'none') continue;
				if (child.cssFloat !== 'none') {
					if (
						parent !== element ||
						source.float ||
						fragments.some((part) => part.kind !== 'text' || part.text.trim()) ||
						!['left', 'inline-start'].includes(child.cssFloat)
					)
						return false;
					source.float = node;
					continue;
				}
				if (node.matches('br')) {
					add(node, { kind: 'break' });
					continue;
				}
				if (
					node.matches('wbr,slot,iframe,input,select,textarea,button') ||
					(!child.display.startsWith('inline') && child.display !== 'ruby')
				)
					return false;
				const attachPrevious = node.matches('sup') && !!node.querySelector('a[data-footnote-ref]');
				const start = pixels(child.marginLeft),
					end = pixels(child.marginRight);
				if (
					attachPrevious ||
					child.display !== 'inline' ||
					node.matches('img,svg,video,canvas,math,ruby,.md-math-inline')
				) {
					const width = layout.atomWidth(node) + start + end;
					if (width < 0 || !Number.isFinite(width)) return false;
					source.atoms.push(node);
					add(node, { kind: 'atom', width, attachPrevious });
					continue;
				}
				const isCode = code || node.matches('code,kbd,samp');
				const barrier = isCode || left(child) + right(child) > 0;
				add(node, { kind: 'edge', side: 'start', width: start + left(child), barrier });
				if (!visit(node, child, isCode)) return false;
				add(node, { kind: 'edge', side: 'end', width: end + right(child), barrier });
			}
		}
		return true;
	}
	if (!visit(element, style, element.matches('code,kbd,samp'))) return;
	const han = text.match(/\p{Script=Han}/gu)?.length ?? 0;
	if (!han || han * 5 < [...text.replace(/\s/gu, '')].length) return;
	if (source.mode === 'balance') source.wordEnds = wordEnds(fragments);
	return source;
}
