/**
 * 找出写坏了的地方：前台会露出源码，或者整段内容不见了。
 * 只找认得准的写法，拿不准的不报。怎么跟作者说由 lint.ts 决定。
 */
import type { Nodes, Parents, Root } from 'mdast';
import { visit } from 'unist-util-visit';
import { readFence } from './fence.ts';
import { isPlainText, languageOf } from './languages.ts';
import { Passage } from './passage.ts';
import { inlineHtml, rejectedTags } from './render/html.ts';
import { calloutHead, callouts, containers, videoUrl } from './render/parse.ts';

export type MistakeKind =
	| 'bold-unpaired'
	| 'callout-unknown'
	| 'code-indented'
	| 'container-unclosed'
	| 'definition-hidden'
	| 'directive-unknown'
	| 'fence-info'
	| 'fence-language'
	| 'fence-unclosed'
	| 'footnote-undefined'
	| 'footnote-unused'
	| 'heading-space'
	| 'heading-underline'
	| 'html-unsupported'
	| 'link-malformed'
	| 'list-space'
	| 'math-loose'
	| 'math-unpaired'
	| 'table-malformed';

export interface Mistake {
	kind: MistakeKind;
	line: number;
	/** 出问题的那一小截。 */
	text: string;
}

/** 段落里没被认成任何写法的文字。有第一组时只取那一组，前面是引用与缩进。 */
const leftovers: [MistakeKind, RegExp][] = [
	['bold-unpaired', /(?<![\\*])\*\*(?!\*)/g],
	['directive-unknown', /^[ \t>]*(:{3,}(?:[ \t].*)?)$/gm],
	['footnote-undefined', /(?<!\\)\[\^[^\]\s[]{1,80}\]/g],
	['heading-space', /^[ \t>]*(#{2,6})(?=[^\s#])/gm],
	['link-malformed', /(?<!\\)\[[^[\]]*\][ \t]*[(（][ \t]*<?(?:https?:|www\.|mailto:|[/#])/gi],
	['math-unpaired', /(?<!\\)\$\$/g],
];
/** 单独一行可能只是巧合，接连两行才算。 */
const runs: [MistakeKind, RegExp][] = [
	['list-space', /^[ \t>]*(?:(?:[-*+]|\d{1,3}[.)])(?=[^\s\d*+-])|\d{1,3}、)/],
	['table-malformed', /^[ \t>]*\|.*\|[ \t]*$/],
];

export function findMistakes(tree: Root, markdown: string): Mistake[] {
	const found: Mistake[] = [];
	const source = (node: Nodes) =>
		markdown.slice(node.position?.start.offset, node.position?.end.offset);
	const lineOf = (node: Nodes) => node.position?.start.line ?? 1;
	const report = (kind: MistakeKind, node: Nodes, text: string) =>
		found.push({ kind, line: lineOf(node), text });

	/** 一块的最后一行是不是它自己的结尾，不是第一行，也不属于里面的内容。 */
	function closed(node: Nodes, fence: RegExp) {
		const text = source(node);
		const from = Math.max(text.lastIndexOf('\n'), text.lastIndexOf('\r')) + 1;
		const inner = 'children' in node ? node.children.at(-1)?.position?.end.offset : undefined;
		return (
			from > 0 &&
			(node.position?.start.offset ?? 0) + from >= (inner ?? 0) &&
			fence.test(text.slice(from).replace(/^[ \t>]*/, ''))
		);
	}

	/** 一段里剩下的文字，照源码的写法。认出来的代码、公式与图片各占一个空字符。 */
	function rest(block: Nodes) {
		const passage = new Passage();
		visit(block, (node) => {
			const start = node.position?.start;
			if (!start) return;
			// 直接写出来的网址也可能是一个没写完整的链接的一部分。
			const bare = node.type === 'link' && markdown[start.offset ?? -1] !== '[';
			if (bare || node.type === 'text' || node.type === 'gardenDelimiter')
				passage.add(source(node), start.line);
			else if (!('children' in node)) passage.add('\0', start.line);
			if (bare) return 'skip';
		});
		return passage;
	}

	function words(block: Nodes, parent: Parents | undefined) {
		const passage = rest(block);
		const { text } = passage;
		for (const [kind, pattern] of leftovers)
			for (const match of text.matchAll(pattern))
				found.push({ kind, line: passage.lineAt(match.index), text: match[1] ?? match[0] });
		// 一对单个的 `$` 中间有命令或上下标，多半是公式，只是写得认不出来。
		const pieces = text.split(/(?<![\\$])\$(?!\$)/);
		let index = 0;
		for (const [i, piece] of pieces.entries()) {
			if (i && i < pieces.length - 1 && /\\[a-z]|\^|_\{/i.test(piece))
				found.push({ kind: 'math-loose', line: passage.lineAt(index - 1), text: `$${piece}$` });
			index += piece.length + 1;
		}
		// 诗里的每一行本来就各占一行。
		if (parent?.type === 'containerDirective' && parent.name === 'poem') return;
		const lines = text.split(/\r\n?|\n/);
		for (const [kind, pattern] of runs) {
			const at = lines.findIndex(
				(line, i) => pattern.test(line) && pattern.test(lines[i + 1] ?? ''),
			);
			if (at !== -1)
				found.push({ kind, line: lineOf(block) + at, text: (lines[at] as string).trim() });
		}
	}

	const notes = new Map<string, Nodes & { type: 'footnoteDefinition' }>();
	const hidden = new Map<string, Nodes>();
	const cited = new Set<string>();
	const linked = new Set<string>();
	const tags = new Set<string>();
	const languages = new Set<string>();
	visit(tree, (node, _, parent) => {
		switch (node.type) {
			case 'paragraph':
			case 'tableCell':
				words(node, parent);
				break;
			case 'heading':
				words(node, parent);
				// 一整句话下面紧跟着 `---`，本来是想画分隔线。
				if (/^[^#][\s\S]*[。！？…；：」』”）][\s>]*-+[ \t]*$/.test(source(node)))
					report('heading-underline', node, '');
				break;
			case 'code': {
				const { mark, lang, rest: extra } = readFence(source(node));
				if (!mark) {
					if (/^\s*[\p{Script=Han}“「《]/u.test(node.value)) report('code-indented', node, '');
					break;
				}
				if (!closed(node, new RegExp(`^${mark[0]}{${mark.length},}[ \\t]*$`)))
					report('fence-unclosed', node, mark);
				if (extra) report('fence-info', node, extra);
				// 同一种语言只说一次。
				const language = lang.toLowerCase();
				if (languageOf(lang) || isPlainText(lang) || languages.has(language)) break;
				languages.add(language);
				report('fence-language', node, lang);
				break;
			}
			case 'containerDirective':
				if (!containers.has(node.name))
					report('directive-unknown', node, source(node).split(/[\r\n]/, 1)[0] as string);
				else if (!closed(node, /^:{3,}[ \t]*$/)) report('container-unclosed', node, node.name);
				break;
			case 'leafDirective':
				if (!videoUrl(node, source(node))) report('directive-unknown', node, source(node));
				break;
			case 'blockquote': {
				const first = node.children[0];
				const head = first?.type === 'paragraph' ? first.children[0] : undefined;
				if (head?.type !== 'text') break;
				const kind = calloutHead(head.value, first?.position?.start.offset, markdown)?.[1];
				if (kind && !callouts.has(kind.toLowerCase())) report('callout-unknown', node, kind);
				break;
			}
			case 'html': {
				// 同一种标签只说一次，在第一次用到的地方。
				const passage = new Passage();
				passage.add(node.value, lineOf(node));
				for (const { name, index } of rejectedTags(node.value, inlineHtml(parent))) {
					if (tags.has(name)) continue;
					tags.add(name);
					found.push({ kind: 'html-unsupported', line: passage.lineAt(index), text: name });
				}
				break;
			}
			case 'footnoteDefinition':
				if (!notes.has(node.identifier)) notes.set(node.identifier, node);
				break;
			case 'footnoteReference':
				cited.add(node.identifier);
				break;
			case 'definition':
				// 「[小明]: 你好」也是一条链接定义，整行都不会显示。
				if (!/^(?:[a-z][a-z\d+.-]*:|[/#.?]|www\.|[\w-]+\.[\w-])/i.test(node.url))
					hidden.set(node.identifier, node);
				break;
			case 'linkReference':
			case 'imageReference':
				linked.add(node.identifier);
				break;
		}
	});
	for (const [identifier, node] of notes)
		if (!cited.has(identifier)) report('footnote-unused', node, `[^${node.label}]`);
	for (const [identifier, node] of hidden)
		if (!linked.has(identifier)) report('definition-hidden', node, source(node));
	return found;
}
