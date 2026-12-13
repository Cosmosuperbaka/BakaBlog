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
	function collect(
		node: (typeof tree.children)[number],
		hand: boolean,
		code: boolean,
		title: boolean,
	) {
		if (node.type === 'text') {
			serif += node.value;
			if (hand) kai += node.value;
			if (code) mono += node.value;
			if (title) display += node.value;
			return;
		}
		if (node.type !== 'element') return;
		const { tagName, properties } = node;
		if (['head', 'script', 'style', 'template'].includes(tagName)) return;
		const classes = Array.isArray(properties.className) ? properties.className : [];
		// prose.css 生成的可见文字不在文本节点里。
		if (properties.dataFootnoteBackref !== undefined) serif += '↑';
		if (classes.includes('md-mermaid-source')) kai += '流程图';
		// 低密度屏默认用楷体，不能要求每个套用 prose 的模板都另加标记。
		const body = properties.dataFont === 'body' || classes.includes('prose');
		hasBody ||= body;
		const useKai =
			hand ||
			body ||
			properties.dataFont === 'kai' ||
			['blockquote', 'figcaption'].includes(tagName);
		const useMono = code || ['pre', 'code', 'kbd', 'samp'].includes(tagName);
		const useDisplay =
			title ||
			/^h[1-3]$/u.test(tagName) ||
			classes.some((name) => displayClasses.has(String(name)));
		for (const child of node.children) collect(child, useKai, useMono, useDisplay);
	}
	for (const child of tree.children) collect(child, false, false, false);
	return {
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
			if (shared) subsets.push({ id: 'shared', family, weight, text: shared });
			if (extra) subsets.push({ id: 'page', family, weight, text: extra });
		} else if (family === 'Baka Kai' && usage.kai) {
			subsets.push({ id: 'kai', family, weight, text: unique(usage.kai + probeText) });
		} else if (family === 'Baka Mono' && usage.mono) {
			subsets.push({ id: 'mono', family, weight, text: ascii + usage.mono });
		}
	}
	return subsets;
}

export async function emitFonts(folder: string | null, usage: Usage, shared = '') {
	const subsets = subsetPlan(usage, shared);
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
