import type { Element } from 'hast';
import { h } from 'hastscript';
import type { HighlighterCore } from 'shiki/core';
import type { Fence } from '../fence.ts';
import { type Language, languageName, languageOf } from '../languages.ts';
import { limits } from './budget.ts';
import { drawDiagram } from './diagram.ts';
import { drawFormula } from './formula.ts';
import { isTag, text } from './inline.ts';
import type { Slot } from './parse.ts';
import type { RenderOptions } from './types.ts';

/** 按需载入的语法；流程图不走着色。 */
const grammars = {
	astro: () => import('shiki/langs/astro.mjs'),
	bash: () => import('shiki/langs/bash.mjs'),
	bat: () => import('shiki/langs/bat.mjs'),
	c: () => import('shiki/langs/c.mjs'),
	console: () => import('shiki/langs/console.mjs'),
	cpp: () => import('shiki/langs/cpp.mjs'),
	csharp: () => import('shiki/langs/csharp.mjs'),
	css: () => import('shiki/langs/css.mjs'),
	dart: () => import('shiki/langs/dart.mjs'),
	diff: () => import('shiki/langs/diff.mjs'),
	dockerfile: () => import('shiki/langs/dockerfile.mjs'),
	go: () => import('shiki/langs/go.mjs'),
	graphql: () => import('shiki/langs/graphql.mjs'),
	html: () => import('shiki/langs/html.mjs'),
	http: () => import('shiki/langs/http.mjs'),
	ini: () => import('shiki/langs/ini.mjs'),
	java: () => import('shiki/langs/java.mjs'),
	javascript: () => import('shiki/langs/javascript.mjs'),
	json: () => import('shiki/langs/json.mjs'),
	jsx: () => import('shiki/langs/jsx.mjs'),
	kotlin: () => import('shiki/langs/kotlin.mjs'),
	latex: () => import('shiki/langs/latex.mjs'),
	lua: () => import('shiki/langs/lua.mjs'),
	makefile: () => import('shiki/langs/makefile.mjs'),
	markdown: () => import('shiki/langs/markdown.mjs'),
	nginx: () => import('shiki/langs/nginx.mjs'),
	php: () => import('shiki/langs/php.mjs'),
	powershell: () => import('shiki/langs/powershell.mjs'),
	python: () => import('shiki/langs/python.mjs'),
	ruby: () => import('shiki/langs/ruby.mjs'),
	rust: () => import('shiki/langs/rust.mjs'),
	scss: () => import('shiki/langs/scss.mjs'),
	sql: () => import('shiki/langs/sql.mjs'),
	svelte: () => import('shiki/langs/svelte.mjs'),
	swift: () => import('shiki/langs/swift.mjs'),
	toml: () => import('shiki/langs/toml.mjs'),
	tsx: () => import('shiki/langs/tsx.mjs'),
	typescript: () => import('shiki/langs/typescript.mjs'),
	vue: () => import('shiki/langs/vue.mjs'),
	xml: () => import('shiki/langs/xml.mjs'),
	yaml: () => import('shiki/langs/yaml.mjs'),
} satisfies Record<Exclude<Language, 'mermaid'>, () => Promise<unknown>>;

/** 每一行开头强调的层数增减；加起来大于零的行要强调。超出末行的写不进数组，不影响结果。 */
function emphasis(ranges: string, lines: number) {
	const changes = new Int32Array(lines + 2);
	for (const part of ranges.split(',')) {
		const range = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part.trim());
		if (!range) continue;
		const from = Math.max(1, Number(range[1]));
		const to = Number(range[2] ?? range[1]);
		if (from > to) continue;
		changes[from] = (changes[from] ?? 0) + 1;
		changes[to + 1] = (changes[to + 1] ?? 0) - 1;
	}
	return changes;
}

async function highlighter(themes: RenderOptions['themes']) {
	const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([
		import('shiki/core'),
		import('shiki/engine/javascript'),
	]);
	const [light, dark] = themes
		? [themes.light, themes.dark]
		: await Promise.all([
				import('shiki/themes/vitesse-light.mjs').then((m) => m.default),
				import('shiki/themes/vitesse-dark.mjs').then((m) => m.default),
			]);
	return createHighlighterCore({
		engine: createJavaScriptRegexEngine(),
		langs: [],
		themes: [
			{ ...light, name: 'md-light' },
			{ ...dark, name: 'md-dark' },
		],
	});
}

export function createVerbatim(themes: RenderOptions['themes']) {
	let engine: Promise<HighlighterCore> | undefined;
	const loaded = new Map<keyof typeof grammars, Promise<void>>();
	const cache = new Map<string, { result: Promise<Element>; chars: number }>();
	let chars = 0;
	function evict(key: string) {
		chars -= cache.get(key)?.chars ?? 0;
		cache.delete(key);
	}
	async function code(value: string, fence: Fence) {
		const lang = languageOf(fence.lang);
		if (lang === 'mermaid') {
			const result = await drawDiagram(value);
			// 宽图横向滚动，要能用键盘聚焦。
			if ('svg' in result)
				return h('figure.md-mermaid', { ariaLabel: '图表', tabIndex: 0 }, result.svg);
			return h('figure.md-mermaid', { dataError: result.error }, h('pre.md-mermaid-source', value));
		}
		const lines = value.split(/\r\n?|\n/);
		const changes = emphasis(fence.lines, lines.length);
		let pre: Element;
		if (lang && lines.length <= limits.codeLines && value.length <= limits.codeChars) {
			engine ??= highlighter(themes).catch((error) => {
				engine = undefined;
				throw error;
			});
			const shiki = await engine;
			let ready = loaded.get(lang);
			if (!ready) {
				ready = shiki.loadLanguage(grammars[lang]().then((m) => m.default)).catch((error) => {
					loaded.delete(lang);
					throw error;
				});
				loaded.set(lang, ready);
			}
			await ready;
			const root = shiki.codeToHast(value.replace(/\r\n?/g, '\n'), {
				lang,
				themes: { light: 'md-light', dark: 'md-dark' },
				defaultColor: false,
				// 默认每行只给半秒，机器忙时超时的行会悄悄少上色；篇幅另有上限，不必再限时。
				tokenizeTimeLimit: 0,
			});
			const block = root.children[0];
			if (block?.type !== 'element') throw new Error('高亮器缺少代码块');
			pre = block;
			pre.properties = { className: ['shiki'], style: pre.properties.style };
		} else {
			const inner = h('code');
			for (const [i, line] of lines.entries()) {
				if (i) inner.children.push(text('\n'));
				inner.children.push(h('span.line', line));
			}
			pre = h('pre.shiki', inner);
		}
		pre.properties.tabIndex = 0;
		const inner = pre.children[0];
		let index = 0;
		let highlight = 0;
		if (isTag(inner, 'code'))
			for (const line of inner.children) {
				if (!isTag(line, 'span')) continue;
				// Shiki 在 HAST 里使用 HTML 属性名，排版钩子统一读取标准的 className。
				delete line.properties.class;
				line.properties.className = ['line'];
				const source = lines[index++] ?? '';
				highlight += changes[index] ?? 0;
				if (highlight) line.properties.dataHighlight = '';
				if (lang === 'diff') {
					const kind = source.startsWith('+')
						? 'add'
						: source.startsWith('-')
							? 'remove'
							: source.startsWith('@@')
								? 'hunk'
								: undefined;
					if (kind) line.properties.dataDiff = kind;
				}
			}
		// 语言与文件名也写在属性上，从页面上复制的代码块粘进编辑器时照旧带着。
		const figure = h('figure.md-code', {
			dataLang: fence.lang || null,
			dataTitle: fence.title || null,
		});
		// 块头始终都在：左边是语言，其后是文件名，右边留给页面放复制按钮。
		const head = h('figcaption.md-code-head', h('span.md-code-lang', languageName(fence.lang)));
		if (fence.title) head.children.push(h('span.md-code-title', fence.title));
		figure.children.push(head, pre);
		return figure;
	}
	return async (slot: Slot) => {
		const key = JSON.stringify(slot);
		let entry = cache.get(key);
		if (entry) cache.delete(key);
		else {
			const result = (
				slot.type === 'code'
					? code(slot.value, slot.fence)
					: drawFormula(slot.value, slot.type === 'math')
			).catch((error) => {
				if (cache.get(key)?.result === result) evict(key);
				throw error;
			});
			entry = { result, chars: key.length };
			chars += entry.chars;
		}
		cache.set(key, entry);
		while (cache.size > limits.cacheEntries || chars > limits.cacheChars)
			evict(cache.keys().next().value as string);
		const rendered = await entry.result;
		// 分块加载失败也会落到源码，下一次预览应能重试。
		if (rendered.tagName === 'figure' && rendered.properties.dataError && cache.get(key) === entry)
			evict(key);
		// 排版钩子可能原地改动任意层的子节点，缓存树不能直接交出去。
		return structuredClone(rendered);
	};
}
