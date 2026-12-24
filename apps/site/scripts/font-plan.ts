import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { buildSubsets, type Face, faces, type SubsetSpec } from '@bakablog/design/fonts';
import { fromHtml } from 'hast-util-from-html';
import { urls } from '../src/data/urls.ts';
import type { SiteData } from '../src/data/views.ts';
import { builtFile, cache, save } from './files.ts';

/**
 * 按字面统计一页的用字。思源宋体的三档各裁各的，一个字只进它真正用到的那几档；
 * Fraunces 与 Courier Prime 整份输出，里面没有的字（汉字）要落到后备的那一档宋体上。
 */
type Han = 'serif' | 'bold' | 'black';
export interface Usage extends Record<Han, string> {
	mono: string;
}

const ascii = Array.from({ length: 95 }, (_, index) => String.fromCharCode(index + 32)).join('');
const unique = (value: Iterable<string>) => [...new Set(value)].join('');

/** data-font 的取值对应的后备宋体，与 base.css 的字面标记一致。 */
const marks: Record<string, Han | 'mono'> = {
	serif: 'serif',
	latin: 'serif',
	mono: 'mono',
	bold: 'bold',
	black: 'black',
	brand: 'black',
};

/** 正文样式里换字面的元素，与 prose.css 一致。 */
const proseTags: Record<string, Han | 'mono'> = {
	h2: 'black',
	h3: 'black',
	h4: 'bold',
	strong: 'bold',
	th: 'bold',
	summary: 'bold',
	code: 'mono',
	kbd: 'mono',
};
const proseClasses: Record<string, Han | 'mono'> = {
	'md-dropcap': 'black',
	'md-pull': 'black',
	'md-callout-title': 'bold',
	'md-postcard-title': 'bold',
	'md-video': 'bold',
	'md-code': 'mono',
	'md-copy': 'bold',
	'md-plain': 'mono',
	'md-mermaid-source': 'mono',
	cjk_fallback: 'serif',
};
/** 正文样式用 content 画出来的字，不在文本节点里。 */
const generated = '—■图表源码（）+·　';

/** 脚本写进页面的字：取脚本里的字符串，免得另维护一份清单。 */
function scriptText(...names: string[]) {
	return names
		.map((name) => {
			const source = readFileSync(join(import.meta.dirname, '../src/scripts', name), 'utf8');
			return (
				source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gmu, '').match(/'[^'\n]*'|`[^`]*`/gu) ?? []
			).join('');
		})
		.join('')
		.replace(/[\p{ASCII}]/gu, '');
}
const formText = scriptText('form.ts', 'talk.ts', 'apply.ts');

export function textFor(html: string) {
	const tree = fromHtml(html);
	const text: Record<Han | 'mono', string> = { serif: '', bold: '', black: '', mono: '' };
	const indexed = { text: '', titles: '' };
	function add(face: Han | 'mono', value: string) {
		text[face] += value;
		if (face === 'mono') text.serif += value;
	}
	function collect(
		node: (typeof tree.children)[number],
		face: Han | 'mono',
		prose: boolean,
		search: 'outside' | 'include' | 'ignore',
		title: boolean,
	) {
		if (node.type === 'text') {
			add(face, node.value);
			if (search === 'include') indexed.text += node.value;
			if (search === 'include' && title) indexed.titles += node.value;
			return;
		}
		if (node.type !== 'element') return;
		const { tagName, properties } = node;
		if (['head', 'script', 'style', 'template'].includes(tagName)) return;
		const classes = Array.isArray(properties.className) ? properties.className.map(String) : [];
		let own = face;
		if (prose) {
			own = proseTags[tagName] ?? own;
			for (const name of classes) own = proseClasses[name] ?? own;
		}
		if (typeof properties.dataFont === 'string') {
			const mark = marks[properties.dataFont];
			if (!mark) throw new Error(`不认识的字面标记：${properties.dataFont}`);
			own = mark;
		}
		for (const value of [
			properties.placeholder,
			properties.dataBusy,
			properties.dataDone,
			properties.dataFailed,
		])
			if (typeof value === 'string') add(own, value);
		if (classes.includes('ui-form')) add('serif', formText);
		if (classes.includes('prose')) add('serif', generated);
		if (properties.dataPagefindIgnore !== undefined || properties.dataFootnoteBackref !== undefined)
			search = 'ignore';
		if (search !== 'ignore' && properties.dataPagefindBody !== undefined) search = 'include';
		// 结果上的类型标签取自 data-pagefind-meta 的 kind，不在文本节点里。
		if (search === 'include' && typeof properties.dataPagefindMeta === 'string')
			indexed.text += properties.dataPagefindMeta.replace(/^[^:]*:/u, '');
		for (const child of node.children)
			collect(child, own, prose || classes.includes('prose'), search, title || tagName === 'h1');
	}
	for (const child of tree.children) collect(child, 'serif', false, 'outside', false);
	const clean = (value: string) => unique(value.replace(/\p{Cc}/gu, ''));
	return {
		serif: clean(text.serif),
		bold: clean(text.bold),
		black: clean(text.black),
		mono: clean(text.mono),
		indexed: clean(indexed.text),
		titles: clean(indexed.titles),
	};
}
export type PageText = ReturnType<typeof textFor>;

export function pageTexts(data: SiteData) {
	return new Map(
		data.routes.map(({ url }) => [url, textFor(readFileSync(builtFile(url), 'utf8'))]),
	);
}

/** 按多少页用到排序，同频字按首次出现的先后。 */
function byFrequency(texts: string[]) {
	const frequency = new Map<string, number>();
	for (const text of texts)
		for (const char of text) frequency.set(char, (frequency.get(char) ?? 0) + 1);
	return [...frequency].sort((left, right) => right[1] - left[1]);
}

/** 半数以上文章都用到的正文字单独成一片，翻到下一篇时不必重新下载。 */
export function sharedText(data: SiteData, pages: ReadonlyMap<string, PageText>) {
	const threshold = Math.max(2, data.posts.length / 2);
	return byFrequency(data.posts.map((post) => pages.get(post.url)?.serif ?? ''))
		.filter(([, count]) => count >= threshold)
		.map(([char]) => char)
		.join('');
}

const hanFaces = faces.filter((face): face is Face & { group: Han } => !face.whole);
const wholeFaces = faces.filter((face) => face.whole);

export function subsetPlan(usage: Usage, shared = '') {
	const subsets: SubsetSpec[] = [];
	for (const face of hanFaces) {
		const text = usage[face.group];
		if (!text) continue;
		const base = face.group === 'serif' ? shared : '';
		if (base) subsets.push({ id: 'shared', face, text: base, ranged: true });
		subsets.push({
			id: 'page',
			face,
			text: [...text].filter((char) => !base.includes(char)).join(''),
		});
	}
	for (const face of wholeFaces)
		subsets.push({
			id: 'whole',
			face,
			text: face.group && usage.mono ? ascii + usage.mono : '',
		});
	return subsets;
}

const searchText = scriptText('search.ts');
const chunkSize = 64;

/** 搜索结果可能用到任何一篇的字：本页的字照常裁，其余按码位分成小片，用到才下载。 */
export function searchPlan(usage: Usage, pages: Iterable<PageText>) {
	const all = [...pages];
	const join = (texts: string[]) =>
		byFrequency(texts)
			.map(([char]) => char)
			.join('');
	const later: Record<Han, string> = {
		// Pagefind 在段落之间补句点和空格。
		serif: `${searchText}${ascii}${join(all.map((page) => page.indexed))}`,
		bold: ascii + join(all.map((page) => page.titles)),
		black: '',
	};
	const subsets = subsetPlan(usage);
	for (const piece of [...subsets]) {
		const group = piece.face.group;
		if (piece.id !== 'page' || !group || group === 'mono' || !later[group]) continue;
		piece.ranged = true;
		const base = new Set(piece.text);
		const extra = [...new Set(later[group])].filter((char) => !base.has(char));
		for (let i = 0; i < extra.length; i += chunkSize)
			subsets.push({
				id: 'result',
				face: piece.face,
				text: extra.slice(i, i + chunkSize).join(''),
				ranged: true,
			});
	}
	return subsets;
}

export async function emitFonts(folder: string, subsets: SubsetSpec[]) {
	const outDir = mkdtempSync(join(cache, 'font-stage-'));
	try {
		const { files, fallbackCss } = await buildSubsets({
			outDir,
			publicPath: urls.fonts,
			subsets,
		});
		cpSync(outDir, join(folder, urls.fonts), { recursive: true, force: false });
		const rules = files.map((file) => file.rule);
		return { files, css: [...rules.reverse(), fallbackCss].join('\n') };
	} finally {
		rmSync(outDir, { recursive: true, force: true, maxRetries: 3 });
	}
}

/** 思源宋体里没有的汉字与中文标点。表情和别的文字本来就交给系统字体，不算。 */
export function missingHan(files: readonly { family: string; missing: string }[]) {
	const chars = files.filter(({ family }) => family.startsWith('Baka Serif'));
	return [...unique(chars.map(({ missing }) => missing).join(''))].filter((char) =>
		/[\p{Script=Han}\u3000-\u303f\uff00-\uffef]/u.test(char),
	);
}

export async function writeStyle(folder: string, url: string, css: string) {
	await save(join(folder, decodeURIComponent(urls.fontStyle(url))), css);
}

/** 预加载每页首屏都要的两片：正文宋体与站名。 */
export function withPreload(
	html: string,
	files: readonly { id: string; family: string; weight: number; italic: boolean; url: string }[],
) {
	const body =
		files.find((file) => file.id === 'shared') ??
		files.find((file) => file.id === 'page' && file.family === 'Baka Serif');
	const brand = files.find((file) => file.family === 'Baka Fraunces' && file.weight === 900);
	const anchor = `<link rel="stylesheet" href="${urls.tokens}"`;
	if (!html.includes(anchor)) throw new Error('页面里找不到令牌样式表，没法插入字体预加载');
	const links = [body, brand].map(
		(file) =>
			file && `<link rel="preload" as="font" type="font/woff2" crossorigin href="${file.url}">`,
	);
	return html.replace(anchor, `${links.filter(Boolean).join('')}${anchor}`);
}
