import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { buildSubsets, faces, type SubsetSpec } from '@bakablog/design/fonts';
import { probeText } from '@bakablog/typeset';
import { fromHtml } from 'hast-util-from-html';
import { urls } from '../src/data/urls.ts';
import type { SiteData } from '../src/data/views.ts';
import { builtFile, cache, save } from './files.ts';

const ascii = Array.from({ length: 95 }, (_, index) => String.fromCharCode(index + 32)).join('');
const unique = (value: string) => [...new Set(value)].join('');
const typography = `blockquote, figcaption, [data-font="kai"] {
	font-family: var(--f-kai);
	font-weight: var(--w-kai);
}
pre, code, kbd, samp { font-family: var(--f-mono); }`;

export interface Usage {
	serif: string;
	kai: string;
	mono: string;
	display: string;
}

// 除各级标题外，站名、文章卡片和正文里的这些字也用 --f-display。
const displayClasses = new Set([
	'ui-mast__name',
	'ui-foot__name',
	'ui-card-title',
	'md-dropcap',
	'md-callout-title',
	'md-postcard-title',
]);

export function textFor(html: string) {
	const tree = fromHtml(html);
	let serif = '';
	let kai = '';
	let mono = '';
	let display = '';
	let hasBody = false;
	let indexed = '';
	let hasIndex = false;
	function collect(
		node: (typeof tree.children)[number],
		hand: boolean,
		code: boolean,
		title: boolean,
		search: 'outside' | 'include' | 'ignore',
	) {
		if (node.type === 'text') {
			serif += node.value;
			if (search === 'include') indexed += node.value;
			if (hand) kai += node.value;
			if (code) mono += node.value;
			if (title) display += node.value;
			return;
		}
		if (node.type !== 'element') return;
		const { tagName, properties } = node;
		if (['head', 'script', 'style', 'template'].includes(tagName)) return;
		if (tagName === 'input' && properties.type === 'search') serif += properties.placeholder ?? '';
		// 短记、作品和相册的 h1 在索引正文外，Pagefind 仍会取它作结果标题。
		if (properties.dataPagefindIgnore !== undefined || properties.dataFootnoteBackref !== undefined)
			search = 'ignore';
		if (search !== 'ignore') {
			const inIndex = properties.dataPagefindBody !== undefined;
			hasIndex ||= inIndex;
			if (inIndex || tagName === 'h1') search = 'include';
		}
		const classes = Array.isArray(properties.className) ? properties.className : [];
		// prose.css 生成的可见文字不在文本节点里。
		if (properties.dataFootnoteBackref !== undefined) serif += '↑';
		// 结果卡片上的类型标签取自 data-pagefind-meta 的 kind，不在文本节点里。
		if (search === 'include' && typeof properties.dataPagefindMeta === 'string')
			indexed += properties.dataPagefindMeta.replace(/^[^:]*:/u, '');
		if (classes.includes('md-mermaid-source')) kai += '图表源码';
		// 低密度屏默认用楷体，不能要求每个套用 prose 的模板都另加标记。
		const body = properties.dataFont === 'body' || classes.includes('prose');
		hasBody ||= body;
		const useKai =
			hand ||
			body ||
			classes.includes('md-mermaid') ||
			properties.dataFont === 'kai' ||
			['blockquote', 'figcaption'].includes(tagName);
		const useMono = code || ['pre', 'code', 'kbd', 'samp'].includes(tagName);
		const useDisplay =
			title ||
			/^h[1-3]$/u.test(tagName) ||
			classes.some((name) => displayClasses.has(String(name)));
		for (const child of node.children) collect(child, useKai, useMono, useDisplay, search);
	}
	for (const child of tree.children) collect(child, false, false, false, 'outside');
	return {
		indexed: hasIndex ? unique(indexed) : '',
		serif: unique(serif),
		kai: unique(kai),
		mono: unique(mono),
		display: unique(display),
		hasBody,
	};
}

export function pageTexts(data: SiteData) {
	return new Map(
		data.routes.map(({ url }) => [url, textFor(readFileSync(builtFile(url), 'utf8'))]),
	);
}

function pageFrequency(texts: string[]) {
	const frequency = new Map<string, number>();
	for (const text of texts) {
		for (const char of text) frequency.set(char, (frequency.get(char) ?? 0) + 1);
	}
	return Array.from(frequency);
}

export function sharedText(data: SiteData, pages: Map<string, Usage>) {
	const common = pageFrequency(data.posts.map((post) => pages.get(post.url)?.serif ?? ''))
		.filter(([, count]) => count >= Math.max(2, data.posts.length / 2))
		.map(([char]) => char)
		.join('');
	return common.replace(/\p{Cc}/gu, '');
}

export function combined(pages: Map<string, Usage>): Usage {
	const text = (key: keyof Usage) =>
		unique(Array.from(pages.values(), (usage) => usage[key]).join(''));
	return { serif: text('serif'), kai: text('kai'), mono: text('mono'), display: text('display') };
}

async function publishSubsets(folder: string | null, subsets: SubsetSpec[]) {
	const outDir = mkdtempSync(join(cache, 'font-stage-'));
	try {
		const result = await buildSubsets({ outDir, publicPath: urls.fonts, subsets });
		if (folder) cpSync(outDir, join(folder, urls.fonts), { recursive: true, force: false });
		return result;
	} finally {
		rmSync(outDir, { recursive: true, force: true, maxRetries: 3 });
	}
}

export function subsetPlan(usage: Usage, shared = '') {
	const base = new Set(shared);
	// 字宽行程能跨过未请求的字，自检样字必须确实随每个字重出片。
	const extra = [...new Set(usage.serif + probeText)].filter((char) => !base.has(char)).join('');
	const subsets: SubsetSpec[] = [];
	for (const { family, weight } of faces) {
		if (family === 'Baka Serif') {
			// 新致宋原版登记在 300，标题两档都从它取字，避免 400 换成屏幕版。
			if (usage.display)
				subsets.push({
					id: 'display',
					family,
					as: 'Baka Serif Display',
					weight,
					sourceWeight: 300,
					text: usage.display,
				});
			if (shared) subsets.push({ id: 'shared', family, weight, text: shared, ranged: true });
			if (extra) subsets.push({ id: 'page', family, weight, text: extra });
		} else if (family === 'Baka Kai' && usage.kai) {
			subsets.push({ id: 'kai', family, weight, text: unique(usage.kai + probeText) });
		} else if (family === 'Baka Mono' && usage.mono) {
			subsets.push({ id: 'mono', family, weight, text: ascii + usage.mono });
		}
	}
	return subsets;
}

// 搜索状态由脚本写入，不在静态 HTML 中。空状态还会用楷体回显查询词。
const statusText =
	'正在找……没有找到「」。换个说法，或者去归档里翻翻。处以上先列出前搜索索引没能载入稍后再试0123456789 ';
const chunkSize = 64;

export function searchPlan(usage: Usage, pages: Iterable<ReturnType<typeof textFor>>) {
	const all = Array.from(pages);
	// 多篇共有的字优先聚在一起，同频字按首次出现顺序排列，尽量让同一篇的字落在一起。
	const indexed = pageFrequency(all.map((page) => page.indexed))
		.sort((a, b) => b[1] - a[1])
		.map(([char]) => char)
		.join('');
	const kai = statusText + indexed + all.map((page) => page.kai).join('');
	// 首屏只预加载本页文字，状态和结果不参与预加载。同一字面各片互不重叠。
	const subsets = subsetPlan({ ...usage, kai: usage.kai || probeText });
	for (const piece of [...subsets]) {
		if (piece.family === 'Baka Mono' || piece.as) continue;
		piece.ranged = true;
		const base = new Set(piece.text);
		const text = piece.family === 'Baka Kai' ? kai : `${indexed}. `; // Pagefind 在段落间补句点和空格。
		const extra = [...new Set(text)].filter((char) => !base.has(char) && !/\p{Cc}/u.test(char));
		for (let i = 0; i < extra.length; i += chunkSize)
			subsets.push({ ...piece, id: 'result', text: extra.slice(i, i + chunkSize).join('') });
	}
	return subsets;
}

export async function emitFonts(folder: string | null, subsets: SubsetSpec[]) {
	const { files, tables, fallbackCss } = await publishSubsets(folder, subsets);
	const rules = files.map((file) => file.rule);
	return { files, tables, css: [...rules.reverse(), fallbackCss, typography].join('\n') };
}

export function writeStyles(
	folder: string,
	url: string,
	fonts: Awaited<ReturnType<typeof emitFonts>>,
) {
	save(join(folder, decodeURIComponent(urls.fontStyle(url))), fonts.css);
	save(join(folder, decodeURIComponent(urls.tables(url))), JSON.stringify(fonts.tables));
}
