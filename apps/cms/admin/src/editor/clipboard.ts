import { webUrl } from '@bakablog/markdown/address';
import { isPlainText, languageOf } from '@bakablog/markdown/languages';
import { codeSpan, destination, escapeText } from './escape.ts';

/**
 * 剪贴板与拖放里往往同时有几样东西：文字、带格式的 HTML、图片。该用哪一样由这里决定，
 * 别处来的 HTML 也在这里收拾成编辑面认得的样子。
 */

/** 系统认不出类型的 HEIC 照片也算，交给上传去说明该怎么办。 */
export const imagesIn = (data: DataTransfer | null) =>
	[...(data?.files ?? [])].filter(
		({ type, name }) => type.startsWith('image/') || /\.hei[cf]$/i.test(name),
	);

function parse(html: string) {
	const { body } = new DOMParser().parseFromString(html, 'text/html');
	for (const node of body.querySelectorAll('style, script')) node.remove();
	return body;
}
const words = (node: Node) => (node.textContent ?? '').trim();

/** 粘贴时该上传的图片。从表格、文档软件里复制文字会附带一张快照，那时要的是文字。 */
export function pastedImages(data: DataTransfer | null) {
	const files = imagesIn(data);
	if (!data || !files.length) return [];
	const html = data.getData('text/html');
	if (html) return words(parse(html)) ? [] : files;
	// 从文件夹里复制图片时，文字就是文件名。
	const names = files.map(({ name }) => name.normalize());
	const lines = data
		.getData('text/plain')
		.normalize()
		.split(/[\r\n]+/);
	return lines.every((line) => !line.trim() || names.some((name) => line.trim().endsWith(name)))
		? files
		: [];
}

const remote = (url: string | null) => !!url && /^https?:/i.test(url) && !!webUrl(url);

/** 有几张图带不过来：地址指着原来那台电脑上的文件，或者图就写在 HTML 里。 */
export function lostImages(data: DataTransfer | null) {
	const html = data?.getData('text/html') ?? '';
	return /<img\b/i.test(html)
		? [...parse(html).querySelectorAll('img')].filter((img) => !remote(img.getAttribute('src')))
				.length
		: 0;
}

/** 从 VS Code 复制的内容与它的语言。它给的 HTML 每行一个段落，会丢掉缩进，所以用纯文字。 */
export function fromCodeEditor(data: DataTransfer | null) {
	const about = data?.getData('vscode-editor-data');
	const text = data?.getData('text/plain').replace(/\r\n?/g, '\n').replace(/\n$/, '');
	const mode = about && /"mode":"([^"]+)"/.exec(about)?.[1];
	return mode && text ? { text, lang: languageOf(mode) ?? (isPlainText(mode) ? '' : mode) } : null;
}

/* ── 表格 ───────────────────────────────────────────── */

const cjk = String.raw`[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3000-\u303f\uff00-\uffef‘’“”…—]`;
const folded = new RegExp(String.raw`(?<=${cjk})[ \t]*\r?\n\s*(?=${cjk})`, 'gu');
/** HTML 源码里的换行只当一个空格；夹在两个中文字之间的是源码折行，不留空格。 */
const flow = (text: string) => text.replace(folded, '').replace(/[ \t\r\n\f]+/g, ' ');

const emphasis: Record<string, string> = {
	strong: '**',
	b: '**',
	em: '*',
	i: '*',
	del: '~~',
	s: '~~',
};
/** 格子里的竖线都要转义，不然会多出一格。 */
const piped = (text: string, inBrackets: boolean) =>
	text
		.split('|')
		.map((part) => escapeText(part, { inBrackets }))
		.join('\\|');
const address = (url: string) => destination(url).replaceAll('|', '%7C');

/** 一格里的内容写成一行 Markdown，分了段的用换行标签隔开。open 是外面已经开着的写法。 */
function inline(node: Node, open: readonly string[] = []): string {
	if (node.nodeType === Node.TEXT_NODE)
		return piped(flow(node.textContent ?? ''), open.includes('['));
	if (!(node instanceof HTMLElement)) return '';
	const name = node.localName;
	if (name === 'br') return '<br>';
	if (name === 'code') return codeSpan(flow(words(node))).replaceAll('|', '\\|');
	if (name === 'img') {
		const alt = piped(node.getAttribute('alt') ?? '', true);
		return `![${alt}](${address(node.getAttribute('src') ?? '')})`;
	}
	const href = name === 'a' ? node.getAttribute('href') : null;
	const mark = href ? '[' : emphasis[name];
	if (!mark || open.includes(mark)) return contents(node, open);
	const [, before = '', core = '', after = ''] =
		/^(\s*)(.*?)(\s*)$/s.exec(contents(node, [...open, mark])) ?? [];
	if (!core) return before;
	return before + (href ? `[${core}](${address(href)})` : mark + core + mark) + after;
}

function contents(node: Node, open: readonly string[]) {
	let out = '';
	let closed = false;
	for (const child of node.childNodes) {
		const text = inline(child, open);
		const block = child instanceof HTMLElement && child.matches('p, div');
		if (text.trim() && out.trim() && (block || closed)) out = `${out.trimEnd()}<br>`;
		out += text;
		if (text.trim()) closed = block;
	}
	return out;
}

const alignments: Record<string, string> = { center: ':-:', right: '--:' };
const alignment = (node: HTMLElement) =>
	alignments[(node.style.textAlign || node.getAttribute('align') || '').toLowerCase()] ?? '---';

interface Cell {
	text: string;
	align: string;
}

/**
 * 写成 Markdown 的表格：第一行作表头，合并掉的格子留空，整行整列都空的略去。
 * 只有一列的、格子里还套着列表或标题的，是拿表格来排版，给 null。
 */
export function tableMarkdown(table: HTMLTableElement): string | null {
	if (table.querySelector('table, ul, ol, pre, blockquote, h1, h2, h3, h4, h5, h6')) return null;
	const rows = [...table.rows].filter((row) => row.style.display !== 'none');
	const grid = rows.map((): (Cell | null)[] => []);
	for (const [y, row] of rows.entries()) {
		let x = 0;
		for (const node of row.cells) {
			while (grid[y]?.[x] !== undefined) x++;
			const text = contents(node, []).replace(/^(?:\s|<br>)+|(?:\s|<br>)+$/g, '');
			for (const line of grid.slice(y, y + (node.rowSpan || rows.length)))
				for (let i = 0; i < node.colSpan; i++) line[x + i] = null;
			if (text) (grid[y] as Cell[])[x] = { text, align: alignment(node) };
			x += node.colSpan;
		}
	}
	const [head, ...body] = grid.filter((line) => line.some(Boolean));
	if (!head) return null;
	const columns = Array.from({ length: Math.max(...grid.map((line) => line.length)) }, (_, x) =>
		[head, ...body].map((line) => line[x] ?? null),
	).filter((column) => column.some(Boolean));
	if (columns.length < 2) return null;
	const line = (cells: string[]) => `| ${cells.join(' | ')} |`;
	const rule = columns.map((column) => {
		// 对齐看数据，表头往往另有一套。
		const said = (body.length ? column.slice(1) : column).flatMap((one) => one?.align ?? []);
		return new Set(said).size === 1 ? (said[0] as string) : '---';
	});
	const [first, ...rest] = [head, ...body].map((_, y) =>
		line(columns.map((column) => column[y]?.text ?? '')),
	);
	return [first, line(rule), ...rest].join('\n');
}

/** 剪贴板里只有一张表格时，给出它的 Markdown。 */
export function pastedTable(data: DataTransfer | null) {
	const html = data?.getData('text/html') ?? '';
	if (!/<table\b/i.test(html)) return null;
	const body = tidy(parse(html));
	const [table, ...more] = body.querySelectorAll('pre.md-raw');
	return table && !more.length && words(body) === words(table) ? table.textContent : null;
}

/* ── 别处来的 HTML ──────────────────────────────────── */

const looks: [string, (style: CSSStyleDeclaration) => boolean][] = [
	['strong', ({ fontWeight }) => /^(?:bold|bolder|[6-9]00)$/.test(fontWeight)],
	['em', ({ fontStyle }) => fontStyle === 'italic'],
	[
		's',
		({ textDecoration, textDecorationLine }) =>
			`${textDecoration} ${textDecorationLine}`.includes('line-through'),
	],
];

const unwrap = (node: Element) => node.replaceWith(...node.childNodes);

/** 就地收拾：只留编辑面写得出的格式，用不了的图片与链接去掉，表格换成 Markdown。 */
export function tidy<Root extends HTMLElement>(root: Root): Root {
	const make = (name: string) => root.ownerDocument.createElement(name);
	const all = <Name extends keyof HTMLElementTagNameMap>(name: Name) => root.querySelectorAll(name);
	// Google 文档用一个不加粗的 b 包住全部内容，真正的加粗、斜体写在 span 的样式里。
	for (const node of all('b')) if (/^(?:normal|400)$/.test(node.style.fontWeight)) unwrap(node);
	for (const node of all('span')) {
		if (node.closest('h1, h2, h3, h4, h5, h6, pre, code')) continue;
		for (const [name, matches] of looks) {
			if (!matches(node.style)) continue;
			const mark = make(name);
			mark.append(...node.childNodes);
			node.append(mark);
		}
	}
	for (const node of all('img')) if (!remote(node.getAttribute('src'))) node.remove();
	// 相对地址与页内锚点离开原来的页面就不对了。
	for (const node of all('a')) {
		const href = node.getAttribute('href') ?? '';
		if (!/^(?:https?|mailto):/i.test(href) || !webUrl(href, true)) unwrap(node);
	}
	for (const node of all('pre')) {
		const names = [node.parentElement, node, node.querySelector('code')].map((el) => el?.className);
		const lang = /\b(?:lang(?:uage)?|highlight-source)-([\w+#-]+)/.exec(names.join(' '))?.[1];
		if (lang) node.setAttribute('data-lang', lang);
		// 从前台或预览复制来的：语言与文件名写在外面那一层，块头的字不要。
		const figure = node.closest<HTMLElement>('.md-code');
		for (const name of ['data-lang', 'data-title']) {
			const value = figure?.getAttribute(name);
			if (value) node.setAttribute(name, value);
		}
		figure?.replaceWith(node);
	}
	for (const table of all('table')) {
		const markdown = tableMarkdown(table);
		// 拿来排版的表格，每格各自成段；写成 Markdown 的，标题在外面另成一段。
		for (const node of table.querySelectorAll(markdown ? 'caption' : 'caption, td, th')) {
			if (node.closest('table') !== table) continue;
			const block = make('div');
			block.append(...node.childNodes);
			if (markdown) table.before(block);
			else node.replaceWith(block);
		}
		if (!markdown) continue;
		const source = make('pre');
		source.className = 'md-raw';
		source.textContent = markdown;
		table.replaceWith(source);
	}
	const texts = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	while (texts.nextNode()) {
		const text = texts.currentNode as Text;
		const joined = text.data.replace(folded, '');
		if (joined !== text.data && !text.parentElement?.closest('pre')) text.data = joined;
	}
	// 空行只是版面，正文里段与段之间自有间隔。
	for (const node of root.querySelectorAll('p, div'))
		if (!words(node) && !node.querySelector('img, hr')) node.remove();
	return root;
}
