import type { Element } from 'hast';
import { h } from 'hastscript';
import type { Code } from 'mdast';
import type { HighlighterCore } from 'shiki/core';
import { limits } from './budget.ts';
import { drawDiagram } from './diagram.ts';
import { parseFragment } from './html.ts';
import { isTag, text } from './inline.ts';
import type { Slot } from './parse.ts';
import type { RenderOptions } from './types.ts';

const grammars = {
	javascript: () => import('shiki/langs/javascript.mjs'),
	typescript: () => import('shiki/langs/typescript.mjs'),
	jsx: () => import('shiki/langs/jsx.mjs'),
	tsx: () => import('shiki/langs/tsx.mjs'),
	shellscript: () => import('shiki/langs/shellscript.mjs'),
	python: () => import('shiki/langs/python.mjs'),
	yaml: () => import('shiki/langs/yaml.mjs'),
	cpp: () => import('shiki/langs/cpp.mjs'),
	c: () => import('shiki/langs/c.mjs'),
	csharp: () => import('shiki/langs/csharp.mjs'),
	html: () => import('shiki/langs/html.mjs'),
	css: () => import('shiki/langs/css.mjs'),
	json: () => import('shiki/langs/json.mjs'),
	markdown: () => import('shiki/langs/markdown.mjs'),
	sql: () => import('shiki/langs/sql.mjs'),
	rust: () => import('shiki/langs/rust.mjs'),
	go: () => import('shiki/langs/go.mjs'),
	java: () => import('shiki/langs/java.mjs'),
	diff: () => import('shiki/langs/diff.mjs'),
};
type Language = keyof typeof grammars;
const aliases = new Map<string, Language>([
	['js', 'javascript'],
	['mjs', 'javascript'],
	['ts', 'typescript'],
	['sh', 'shellscript'],
	['bash', 'shellscript'],
	['zsh', 'shellscript'],
	['py', 'python'],
	['yml', 'yaml'],
	['c++', 'cpp'],
	['c#', 'csharp'],
	['cs', 'csharp'],
	['md', 'markdown'],
	['rs', 'rust'],
]);
const languageNames: Record<Language, string> = {
	javascript: 'JavaScript',
	typescript: 'TypeScript',
	jsx: 'JSX',
	tsx: 'TSX',
	shellscript: 'Shell',
	python: 'Python',
	yaml: 'YAML',
	cpp: 'C++',
	c: 'C',
	csharp: 'C#',
	html: 'HTML',
	css: 'CSS',
	json: 'JSON',
	markdown: 'Markdown',
	sql: 'SQL',
	rust: 'Rust',
	go: 'Go',
	java: 'Java',
	diff: 'Diff',
};
function language(label: string) {
	return aliases.get(label) ?? (Object.hasOwn(grammars, label) ? (label as Language) : undefined);
}

function metadata(meta: string, lines: number) {
	let title = '';
	const changes = new Int32Array(lines + 2);
	for (const match of meta.matchAll(
		/(?:^|\s)(?:title="((?:\\.|[^"\\])*)"|\{([\d,\s-]+)\})(?=\s|$)/g,
	)) {
		if (match[1] !== undefined)
			title = match[1].replace(
				/\\([!-/:-@[-\x60{-~])|&(?:#x[\da-f]+|#\d+|[a-z][\da-z]*);/gi,
				(raw, escaped?: string) => {
					if (escaped) return escaped;
					const node = parseFragment(raw)[0];
					return node?.type === 'text' ? node.value : raw;
				},
			);
		else
			for (const part of (match[2] ?? '').split(',')) {
				const range = /^(\d+)(?:-(\d+))?$/.exec(part.trim());
				if (!range) continue;
				const from = Math.max(1, Number(range[1]));
				const to = Math.min(lines, Number(range[2] ?? range[1]));
				if (from <= to) {
					changes[from] = (changes[from] ?? 0) + 1;
					changes[to + 1] = (changes[to + 1] ?? 0) - 1;
				}
			}
	}
	return { title, changes };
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

async function formula(slot: Exclude<Slot, Code>) {
	const displayMode = slot.type === 'math';
	const wrapper = h(displayMode ? 'div.md-math' : 'span.md-math-inline');
	const katex = await import('katex');
	try {
		const html = katex.default.renderToString(slot.value, {
			displayMode,
			trust: false,
			throwOnError: true,
			strict: 'error',
			maxSize: limits.mathSize,
			maxExpand: limits.mathExpand,
		});
		const children = parseFragment(html);
		const stack = children.slice();
		while (stack.length) {
			const node = stack.pop();
			if (node?.type !== 'element') continue;
			if (typeof node.properties.style === 'string') {
				for (const match of node.properties.style.matchAll(
					/([+-]?(?:\d*\.\d+|\d+)(?:e[+-]?\d+)?)em\b/gi,
				))
					if (Math.abs(Number(match[1])) > limits.mathEm) return failed();
			}
			for (const child of node.children) stack.push(child);
		}
		for (const child of children)
			if (child.type === 'element' || child.type === 'text') wrapper.children.push(child);
	} catch (error) {
		if (!(error instanceof katex.default.ParseError)) throw error;
		return failed();
	}
	return wrapper;
	function failed() {
		wrapper.properties.dataError = '';
		wrapper.children = [text(slot.value)];
		return wrapper;
	}
}

export function createVerbatim(themes: RenderOptions['themes']) {
	let engine: Promise<HighlighterCore> | undefined;
	const loaded = new Map<Language, Promise<void>>();
	const cache = new Map<string, { result: Promise<Element>; chars: number }>();
	let chars = 0;
	function evict(key: string) {
		chars -= cache.get(key)?.chars ?? 0;
		cache.delete(key);
	}
	async function code(node: Code) {
		const label = node.lang?.toLowerCase() ?? '';
		const lang = language(label);
		if (label === 'mermaid') {
			const result = await drawDiagram(node.value);
			// 宽图横向滚动，要能用键盘聚焦。
			if ('svg' in result)
				return h('figure.md-mermaid', { ariaLabel: '图表', tabIndex: 0 }, result.svg);
			return h(
				'figure.md-mermaid',
				{ dataError: result.error },
				h('pre.md-mermaid-source', node.value),
			);
		}
		const lines = node.value.split(/\r\n?|\n/);
		const meta = node.meta ?? '';
		const { title, changes } = metadata(meta, lines.length);
		let pre: Element;
		if (lang && lines.length <= limits.codeLines && node.value.length <= limits.codeChars) {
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
			const root = shiki.codeToHast(node.value.replace(/\r\n?/g, '\n'), {
				lang,
				themes: { light: 'md-light', dark: 'md-dark' },
				defaultColor: false,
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
		const figure = h('figure.md-code', {
			dataLang: lang ? label : 'text',
			dataLines: lines.length,
		});
		// 块头始终都在：左边是语言，其后是文件名，右边留给页面放复制按钮。
		const head = h(
			'figcaption.md-code-head',
			h('span.md-code-lang', lang ? languageNames[lang] : '文本'),
		);
		if (title) {
			figure.properties.dataTitle = title;
			head.children.push(h('span.md-code-title', title));
		}
		figure.children.push(head, pre);
		return figure;
	}
	return async (slot: Slot) => {
		const key = JSON.stringify(
			slot.type === 'code' ? ['code', slot.lang, slot.meta, slot.value] : [slot.type, slot.value],
		);
		let entry = cache.get(key);
		if (entry) cache.delete(key);
		else {
			const result = (slot.type === 'code' ? code(slot) : formula(slot)).catch((error) => {
				if (cache.get(key)?.result === result) evict(key);
				throw error;
			});
			entry = {
				result,
				chars:
					slot.value.length +
					(slot.type === 'code' ? (slot.meta?.length ?? 0) + (slot.lang?.length ?? 0) : 0),
			};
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
