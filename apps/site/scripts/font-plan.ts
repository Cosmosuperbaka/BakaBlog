import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { buildSubsets, type SubsetSpec } from '@bakablog/design/fonts';
import { fromHtml } from 'hast-util-from-html';
import { SKIP, visit } from 'unist-util-visit';
import { urls } from '../src/data/urls.ts';
import type { SiteData } from '../src/data/views.ts';
import { builtFile, cache, save } from './files.ts';

const ascii = Array.from({ length: 95 }, (_, index) => String.fromCharCode(index + 32)).join('');
const unique = (value: string) => [...new Set(value)].join('');
/**
 * 排版引擎启动时拿这些字核对字宽（见 @bakablog/typeset 的 dom/probe.ts）。字宽表的区段会跨过子集没收的字，
 * 子集里没有这些字时浏览器改用回退字体，自检就会失败、整页退回原生排版，所以每份正文子集都带上。
 */
const probeText = 'WiAM09az.?!48《》，。天地中文“';
const typography = `:root {
	--serif: "Baka Serif", "Baka Serif Fallback", serif;
	--kai: "Baka Kai", "Baka Kai Fallback", var(--serif);
	--mono: "Baka Mono", var(--serif), monospace;
}
body { font-family: var(--serif); }
blockquote, figcaption, [data-font="kai"] { font-family: var(--kai); }
pre, code, kbd, samp { font-family: var(--mono); }`;

export interface Usage {
	serif: string;
	kai: string;
	mono: string;
}

export function textFor(html: string): Usage {
	const tree = fromHtml(html);
	let serif = '';
	let kai = '';
	let mono = '';
	visit(tree, (node) => {
		if (node.type === 'text') serif += node.value;
		if (node.type !== 'element') return;
		if (['head', 'script', 'style', 'template'].includes(node.tagName)) return SKIP;
		// data-font="body" 标出读者能在阅读设置里换成楷体的正文：宋体、楷体两份子集都要有这些字。
		const hand =
			['blockquote', 'figcaption'].includes(node.tagName) ||
			node.properties.dataFont === 'kai' ||
			node.properties.dataFont === 'body';
		if (hand || ['pre', 'code', 'kbd', 'samp'].includes(node.tagName)) {
			visit(node, 'text', (child) => {
				if (hand) kai += child.value;
				else mono += child.value;
			});
		}
	});
	return { serif: unique(serif), kai: unique(kai), mono: unique(mono) };
}

export function pageTexts(data: SiteData) {
	return new Map(
		data.routes.map(({ url }) => [url, textFor(readFileSync(builtFile(url), 'utf8'))]),
	);
}

export function sharedText(data: SiteData, pages: Map<string, Usage>) {
	const frequency = new Map<string, number>();
	for (const post of data.posts) {
		for (const char of pages.get(post.url)?.serif ?? '')
			frequency.set(char, (frequency.get(char) ?? 0) + 1);
	}
	const common = Array.from(frequency)
		.filter(([, count]) => count >= Math.max(2, data.posts.length / 2))
		.map(([char]) => char)
		.join('');
	return common.replace(/\p{Cc}/gu, '');
}

export function combined(pages: Map<string, Usage>): Usage {
	const text = (key: keyof Usage) =>
		unique(Array.from(pages.values(), (usage) => usage[key]).join(''));
	return { serif: text('serif'), kai: text('kai'), mono: text('mono') };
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

export async function emitFonts(folder: string | null, usage: Usage, shared = '') {
	const base = new Set(shared);
	const extra = unique(usage.serif + probeText)
		.split('')
		.filter((char) => !base.has(char))
		.join('');
	const subsets: SubsetSpec[] = [];
	if (shared) subsets.push({ id: 'shared', family: 'Baka Serif', weight: 400, text: shared });
	if (extra) subsets.push({ id: 'page', family: 'Baka Serif', weight: 400, text: extra });
	if (usage.kai)
		subsets.push({
			id: 'kai',
			family: 'Baka Kai',
			weight: 400,
			text: unique(usage.kai + probeText),
		});
	if (usage.mono)
		subsets.push({ id: 'mono', family: 'Baka Mono', weight: 400, text: ascii + usage.mono });
	const { files, tables, fallbackCss } = await publishSubsets(folder, subsets);
	const rules = files.map((file) => {
		if (file.id !== 'shared') return file.rule;
		const range = [...shared].map((char) => `U+${char.codePointAt(0)?.toString(16)}`).join(',');
		return file.rule.replace('}', `  unicode-range: ${range};\n}`);
	});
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
