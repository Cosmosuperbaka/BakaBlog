/**
 * 文章页要的视图：正文的页面级装饰、汉字日期、月令与花种的替补。都是纯函数。
 * 渲染器只给标题 id、只出文末注释；首字、锚点、网址折行与边注由页面补上（约定见 prose.css 开头）。
 */
import type { Channel } from '@bakablog/contract';
import { drawnMonths } from '@bakablog/design/flora';
import { fromHtml } from 'hast-util-from-html';
import { toHtml } from 'hast-util-to-html';
import type { SiteData } from './views.ts';

export type PostView = ReturnType<SiteData['post']>;

// 站点没有直接依赖 hast 的类型包，从解析器的返回值推出节点类型。
type Root = ReturnType<typeof fromHtml>;
type RootContent = Root['children'][number];
type Element = Extract<RootContent, { type: 'element' }>;
type ElementContent = Element['children'][number];

const graphemes = new Intl.Segmenter('zh', { granularity: 'grapheme' });
const isElement = (node: RootContent | ElementContent | undefined): node is Element =>
	node?.type === 'element';
const classes = (node: Element) =>
	Array.isArray(node.properties.className) ? node.properties.className.map(String) : [];

function element(tagName: string, properties: Element['properties'], children: ElementContent[]) {
	return { type: 'element', tagName, properties, children } satisfies Element;
}

function walk(parent: Root | Element, visit: (node: Element) => void) {
	for (const node of parent.children) {
		if (!isElement(node)) continue;
		visit(node);
		walk(node, visit);
	}
}

function anchors(tree: Root) {
	for (const node of tree.children) {
		if (!isElement(node) || !/^h[234]$/u.test(node.tagName)) continue;
		const { id } = node.properties;
		if (typeof id !== 'string' || id === 'fn-label') continue;
		node.children.push(
			element('a', { className: ['md-anchor'], href: `#${id}`, ariaLabel: '本节链接' }, [
				{ type: 'text', value: '#' },
			]),
		);
	}
}

function urls(tree: Root) {
	walk(tree, (node) => {
		const [only] = node.children;
		if (
			node.tagName === 'a' &&
			node.children.length === 1 &&
			only?.type === 'text' &&
			only.value === node.properties.href
		)
			node.properties.className = [...classes(node), 'md-url'];
	});
}

/** 第一段的首字包进金笺；开头是引号、括号时连同后一个字。第一块不是以汉字开头的段落就不做。 */
function dropcap(tree: Root) {
	const first = tree.children.find(isElement);
	const text = first?.children[0];
	if (first?.tagName !== 'p' || text?.type !== 'text') return;
	const parts = [...graphemes.segment(text.value)].map((part) => part.segment);
	const count = /^[「『“‘（《]/u.test(parts[0] ?? '') ? 2 : 1;
	const head = parts.slice(0, count).join('');
	if (!/\p{Script=Han}/u.test(head)) return;
	text.value = parts.slice(count).join('');
	first.children.unshift(
		element('span', { className: ['md-dropcap'] }, [{ type: 'text', value: head }]),
	);
}

/**
 * 边注：把每条注释复制一份，放在引用它的那一块之前；宽屏上浮到版心右侧的页边，窄屏上隐藏，
 * 由文末注释承担。边注对读屏隐藏，读屏仍从文末注释读到同样的内容。
 */
function sidenotes(tree: Root) {
	const section = tree.children.find(
		(node): node is Element => isElement(node) && classes(node).includes('md-footnotes'),
	);
	if (!section) return 0;
	const items = new Map<string, Element>();
	walk(section, (node) => {
		if (node.tagName === 'li' && typeof node.properties.id === 'string')
			items.set(node.properties.id, node);
	});
	const placed = new Set<string>();
	const inserts: { before: Element; note: Element }[] = [];
	for (const block of tree.children) {
		if (!isElement(block) || block === section) continue;
		walk(block, (node) => {
			if (node.properties.dataFootnoteRef === undefined) return;
			const target = String(node.properties.href ?? '').slice(1);
			const item = items.get(target);
			if (!item || placed.has(target)) return;
			placed.add(target);
			const number = /\d+$/u.exec(target)?.[0] ?? '';
			const body = structuredClone(item.children).filter(
				(child) => isElement(child) || (child.type === 'text' && child.value.trim()),
			);
			walk({ type: 'root', children: body }, (child) => {
				child.children = child.children.filter(
					(inner) => !isElement(inner) || inner.properties.dataFootnoteBackref === undefined,
				);
				delete child.properties.id;
				// 边注对读屏隐藏，里面的链接仍能点，但不进键盘顺序；键盘读者走文末注释。
				if (child.tagName === 'a') child.properties.tabIndex = -1;
			});
			const note = element(
				'aside',
				{ className: ['ui-sidenote'], dataNote: target, ariaHidden: 'true' },
				[
					element('span', { className: ['ui-sidenote-mark'] }, [{ type: 'text', value: number }]),
					...body,
				],
			);
			inserts.push({ before: block, note });
		});
	}
	for (const { before, note } of inserts)
		tree.children.splice(tree.children.indexOf(before), 0, note);
	return inserts.length;
}

export function decorateBody(html: string, channel: Channel) {
	const tree = fromHtml(html, { fragment: true });
	if (channel === 'life') dropcap(tree);
	anchors(tree);
	urls(tree);
	const notes = sidenotes(tree);
	return { html: toHtml(tree), notes };
}

const digits = '〇一二三四五六七八九';
const han = (value: number) => [...String(value)].map((digit) => digits[Number(digit)]).join('');
function hanNumber(value: number) {
	if (value < 10) return han(value);
	const tens = Math.floor(value / 10);
	const ones = value % 10;
	const lead =
		tens === 1 ? '十' : tens === 2 && ones ? '廿' : tens === 3 && ones ? '卅' : `${han(tens)}十`;
	return lead + (ones ? han(ones) : '');
}

/** 生活向的日期：二〇二六年十一月廿三日。按站点时区取年月日。 */
export function hanDate(iso: string, timeZone: string) {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone,
		year: 'numeric',
		month: 'numeric',
		day: 'numeric',
	}).formatToParts(new Date(iso));
	const part = (type: string) => Number(parts.find((item) => item.type === type)?.value);
	return `${han(part('year'))}年${hanNumber(part('month'))}月${hanNumber(part('day'))}日`;
}

/** 技术向的日期：2026-12-08。 */
export function numericDate(iso: string, timeZone: string) {
	return new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short' }).format(new Date(iso));
}

const aliases = [
	'端月',
	'杏月',
	'桃月',
	'槐月',
	'榴月',
	'荷月',
	'兰月',
	'桂月',
	'菊月',
	'露月',
	'葭月',
	'腊月',
];
/** 月令：按公历月份取一个雅称，跟着本月的花神走。 */
export function monthAlias(month: number) {
	const alias = aliases[month - 1];
	if (!alias) throw new RangeError(`月份必须是 1 到 12，收到 ${month}`);
	return alias;
}

/**
 * 还没有画法的月份暂借最近一个已画好的月份，同样远时取前一个月，季节不至于倒退。
 * 花种补齐后 drawnMonths 自然包含它，这里不用改。全站只在这里处理缺月。
 */
export function flowerMonth(month: number, drawn: ReadonlySet<number> = drawnMonths) {
	if (!drawn.size) throw new Error('还没有任何一种花有画法');
	for (let distance = 0; distance < 12; distance++) {
		for (const candidate of [month - distance, month + distance]) {
			const wrapped = ((candidate - 1 + 12) % 12) + 1;
			if (drawn.has(wrapped)) return wrapped;
		}
	}
	throw new Error('找不到可用的花种');
}

/**
 * 跨文档 View Transitions 的共享元素名：文章卡片与题头用同一套，浏览器才会把花与标题从卡片移到题头。
 * 文章 ID 只保证是 1 到 64 个字符，转成十六进制再用，免得写出非法的标识符。
 */
export function transitionNames(id: string) {
	const safe = Buffer.from(id).toString('hex');
	return { title: `ui-title-${safe}`, flower: `ui-flower-${safe}` };
}
