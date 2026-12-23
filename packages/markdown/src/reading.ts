/**
 * 把正文通读一遍：字数、检查与大纲都从这里取，代码、引用、列表里的内容与前台认得一样。
 * 带着整套 Markdown 解析器，管理界面里放在单独的线程用。
 */
import type { TextStats } from '@bakablog/contract';
import type { Nodes, Parents, Root } from 'mdast';
import { visit } from 'unist-util-visit';
import { readFence } from './fence.ts';
import { languageOf } from './languages.ts';
import { findMistakes, type Mistake } from './mistakes.ts';
import { Passage } from './passage.ts';
import { anchors } from './render/anchors.ts';
import { type Excess, OverBudget } from './render/budget.ts';
import { pairMarks } from './render/inline.ts';
import { calloutHead, callouts, parseSource } from './render/parse.ts';

export interface Section {
	depth: number;
	/** 标题里读者看得到的字。 */
	text: string;
	/** 前台给这个标题的锚点。 */
	id: string;
	line: number;
}

export interface Reading {
	stats: TextStats;
	sections: Section[];
	/** 全部标题的锚点，没有字的标题也有。 */
	anchors: Set<string>;
	/** 逐段读得到的文字。行内代码、公式与网址各占一个空格。 */
	passages: Passage[];
	images: { url: string; alt: string; line: number }[];
	links: { url: string; line: number }[];
	/** Mermaid 图表的源码。 */
	diagrams: { value: string; line: number }[];
	formulas: { value: string; display: boolean; line: number }[];
	mistakes: Mistake[];
	empty: boolean;
	/** 写得太复杂，前台会整篇按原文显示：为什么，读到哪一行停下的。 */
	plain: { reason: Excess; line: number } | null;
}

const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
const word = /[\p{L}\p{N}]+(?:['’.-][\p{L}\p{N}]+)*/gu;
/** 每分钟读多少汉字、多少西文词。 */
const pace = { cjk: 400, latin: 230 };

/** 汉字（含假名、谚文）按字计，西文与数字按词计。 */
function count(texts: readonly string[], images: number): TextStats {
	let characters = 0;
	let latin = 0;
	for (const text of texts) {
		characters += text.match(cjk)?.length ?? 0;
		latin += text.replace(cjk, ' ').match(word)?.length ?? 0;
	}
	const minutes = characters / pace.cjk + latin / pace.latin;
	return { words: characters + latin, readingMinutes: Math.max(1, Math.round(minutes)), images };
}

/** HTML 里标签与注释之外的文字。 */
function htmlText(html: string) {
	let text = '';
	let from = 0;
	for (;;) {
		const open = html.indexOf('<', from);
		if (open === -1) return text + html.slice(from);
		const comment = html.startsWith('<!--', open);
		const close = html.indexOf(comment ? '-->' : '>', open);
		text += html.slice(from, open);
		if (close === -1) return text;
		// 换行留着，后面的字才对得上行号。
		text += html.slice(open, close).replace(/[^\n]+/g, ' ');
		from = close + (comment ? 3 : 1);
	}
}

/** 成对的高亮、遮罩与注音符号，连同注音的读音，都不算正文的字。落单的照原样算。 */
function hiddenMarks(children: readonly Nodes[]) {
	const hidden = new Set<number>();
	if (!children.some((child) => child.type === 'gardenDelimiter')) return hidden;
	const pairs = pairMarks(
		children.map((child) => ({
			symbol: child.type === 'gardenDelimiter' ? child.value : '',
			text: child.type === 'text' ? child.value : '',
		})),
	);
	for (const [start, { end, bar }] of pairs) {
		hidden.add(start).add(end);
		if (bar !== -1) for (let i = bar; i < end; i++) hidden.add(i);
	}
	return hidden;
}

export function readBody(markdown: string): Reading {
	const passages: Passage[] = [];
	const sections: Section[] = [];
	const images: Reading['images'] = [];
	const links: Reading['links'] = [];
	const diagrams: Reading['diagrams'] = [];
	const formulas: Reading['formulas'] = [];
	const ids = new Set<string>();
	const result = { passages, sections, anchors: ids, images, links, diagrams, formulas };
	let tree: Root;
	try {
		tree = parseSource(markdown);
	} catch (error) {
		if (!(error instanceof OverBudget)) throw error;
		return { ...result, stats: count([markdown], 0), mistakes: [], empty: false, plain: error };
	}

	const addresses = new Map<string, string>();
	visit(tree, 'definition', ({ identifier, url }) => {
		if (!addresses.has(identifier)) addresses.set(identifier, url);
	});
	const source = (node: Nodes) =>
		markdown.slice(node.position?.start.offset, node.position?.end.offset);
	/** 直接写出来的网址，不是给一段文字加的链接。 */
	const bare = (node: Nodes) => markdown[node.position?.start.offset ?? -1] !== '[';

	/** 逐段给出行内内容的文字。whole 为真时代码、公式与网址也算，标题的文字要用。 */
	function inline(parent: Parents, emit: (text: string, line: number) => void, whole = false) {
		const hidden = hiddenMarks(parent.children);
		for (const [i, node] of parent.children.entries()) {
			if (hidden.has(i)) continue;
			const line = node.position?.start.line ?? parent.position?.start.line ?? 1;
			switch (node.type) {
				case 'text':
				case 'gardenDelimiter':
					emit(node.value, line);
					break;
				case 'break':
					emit('\n', line);
					break;
				case 'inlineMath':
					if (!whole) formulas.push({ value: node.value, display: false, line });
					emit(whole ? node.value : ' ', line);
					break;
				case 'inlineCode':
					emit(whole ? node.value : ' ', line);
					break;
				case 'image':
				case 'imageReference': {
					const alt = node.alt ?? '';
					emit(whole ? alt : ` ${alt} `, line);
					if (!whole)
						images.push({
							url: node.type === 'image' ? node.url : (addresses.get(node.identifier) ?? ''),
							alt,
							line,
						});
					break;
				}
				case 'link':
				case 'linkReference':
					if (!whole)
						links.push({
							url: node.type === 'link' ? node.url : (addresses.get(node.identifier) ?? ''),
							line,
						});
					if (!whole && node.type === 'link' && bare(node)) emit(' ', line);
					else inline(node, emit, whole);
					break;
				case 'html':
					if (/^<br\b/i.test(node.value)) emit('\n', line);
					break;
				default:
					if ('children' in node) inline(node, emit, whole);
			}
		}
	}
	function words(node: Parents) {
		const passage = new Passage();
		inline(node, (text, line) => passage.add(text, line));
		passages.push(passage);
	}
	const anchor = anchors();
	function block(node: Nodes) {
		const line = node.position?.start.line ?? 1;
		switch (node.type) {
			case 'heading': {
				let text = '';
				inline(node, (part) => (text += part), true);
				text = text.trim();
				const id = anchor(text);
				ids.add(id);
				if (text) sections.push({ depth: node.depth, text, id, line });
				words(node);
				return;
			}
			case 'paragraph':
			case 'tableCell':
				words(node);
				return;
			case 'html': {
				const passage = new Passage();
				passage.add(htmlText(node.value), line);
				passages.push(passage);
				return;
			}
			case 'code':
				if (languageOf(readFence(source(node)).lang) === 'mermaid')
					diagrams.push({ value: node.value, line });
				return;
			case 'math':
				formulas.push({ value: node.value, display: true, line });
				return;
			case 'blockquote': {
				// 提示块的 `[!NOTE]` 是标记，不算字。
				const first = node.children[0];
				const head = first?.type === 'paragraph' ? first.children[0] : undefined;
				if (head?.type !== 'text') break;
				const mark = calloutHead(head.value, first?.position?.start.offset, markdown);
				if (mark && callouts.has((mark[1] as string).toLowerCase()))
					head.value = head.value.slice(mark[0].length);
			}
		}
		if ('children' in node) for (const child of node.children) block(child);
	}
	const mistakes = findMistakes(tree, markdown);
	block(tree);
	const texts = passages.map((passage) => passage.text);
	return {
		...result,
		stats: count(texts, images.length),
		mistakes,
		empty: tree.children.length === 0,
		plain: null,
	};
}
