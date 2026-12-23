import { visit } from 'unist-util-visit';
import { expect, it, vi } from 'vitest';
import { readFence } from '../fence.ts';
import { limits } from './budget.ts';
import { createRenderer } from './index.ts';
import type { Slot } from './parse.ts';
import { createVerbatim } from './verbatim.ts';

const count = vi.hoisted(() => ({ engine: 0, highlight: 0, module: 0, formula: 0 }));
const timeLimits = vi.hoisted(() => new Set<number | undefined>());
const diagrams = vi.hoisted(() => ({ loads: 0, draws: 0 }));
vi.mock('./mermaid.ts', async (original) => {
	diagrams.loads++;
	const module = await original<typeof import('./mermaid.ts')>();
	return {
		renderDiagram(source: string) {
			diagrams.draws++;
			return module.renderDiagram(source);
		},
	};
});

it('无图和超长图不加载图表模块，相同图并发只画一次，缓存不向排版钩子共享节点', async () => {
	let dirty = false;
	const { render } = createRenderer({
		transform(tree) {
			if (dirty)
				visit(tree, 'text', (node) => {
					node.value = '改';
				});
		},
	});
	await render(`普通段落\n\n~~~mermaid\n${'甲'.repeat(limits.mermaidChars + 1)}\n~~~`);
	expect(diagrams.loads).toBe(0);
	const source = '~~~mermaid\ngraph TD\n甲-->乙\n~~~';
	const [a, b] = await Promise.all([render(source), render(source)]);
	expect(a.html).toContain('<svg');
	expect(a).toEqual(b);
	dirty = true;
	expect((await render(source)).html).toContain('改');
	dirty = false;
	expect((await render(source)).html).toBe(a.html);
	expect(diagrams).toEqual({ loads: 1, draws: 1 });
});
vi.mock('shiki/core', async (original) => {
	const core = await original<typeof import('shiki/core')>();
	return {
		...core,
		async createHighlighterCore(...args: Parameters<typeof core.createHighlighterCore>) {
			count.engine++;
			const engine = await core.createHighlighterCore(...args);
			return {
				...engine,
				codeToHast(...options: Parameters<typeof engine.codeToHast>) {
					count.highlight++;
					timeLimits.add(options[1].tokenizeTimeLimit);
					return engine.codeToHast(...options);
				},
			};
		},
	};
});

vi.mock('katex', async (original) => {
	count.module++;
	const katex = await original<typeof import('katex')>();
	return {
		...katex,
		default: {
			...katex.default,
			renderToString(...args: Parameters<typeof katex.default.renderToString>) {
				count.formula++;
				return katex.default.renderToString(...args);
			},
		},
	};
});

it('按需载入、复用并发结果，键区分内容和标注，排版钩子不会污染缓存', async () => {
	let dirty = false;
	const { render } = createRenderer({
		transform(tree) {
			if (dirty)
				visit(tree, 'text', (node) => {
					node.value = '改过的深层文字';
				});
		},
	});
	await render('普通段落\n\n~~~不认识\n原文\n~~~');
	expect(count).toEqual({ engine: 0, highlight: 0, module: 0, formula: 0 });
	const source = '~~~ts title="一" {1}\nlet x=1;\n~~~\n\n$x$';
	const clean = await Promise.all([render(source), render(source)]);
	expect(clean[0]).toEqual(clean[1]);
	expect(count).toEqual({ engine: 1, highlight: 1, module: 1, formula: 1 });
	dirty = true;
	await render(source);
	dirty = false;
	expect((await render(source)).html).toBe(clean[0]?.html);
	await render(source.replace('{1}', '{2}').replace('$x$', () => '$$x$$'));
	await render(source.replace('=1', '=2'));
	expect(count).toEqual({ engine: 1, highlight: 3, module: 1, formula: 2 });
	await render(Array.from({ length: 128 }, (_, i) => `$a_${i}$`).join('，'));
	const old = count.formula;
	await render(source);
	expect(count.formula).toBe(old + 1);
	// 限时会让同一篇在忙的机器上少上色，构建结果就不可复现了。
	expect([...timeLimits]).toEqual([0]);
});

it.each(['条数', '字符'] as const)('缓存预算 %s', async (kind) => {
	const get = createVerbatim(undefined);
	const probe: Slot = { type: 'math', value: 'x' };
	const plain = (value: string): Slot => ({ type: 'code', value, fence: readFence('') });
	/** 正好占满余下的条数或字符。 */
	async function fill() {
		if (kind === '条数') for (let i = 1; i < limits.cacheEntries; i++) await get(plain(String(i)));
		else {
			const used = [probe, plain('')].reduce((sum, slot) => sum + JSON.stringify(slot).length, 0);
			await get(plain('a'.repeat(limits.cacheChars - used)));
		}
	}
	await get(probe);
	await fill();
	let before = count.formula;
	await get(probe);
	expect(count.formula).toBe(before);
	// 再次放入同样的填充项，使探针回到队首，再多一项便会淘汰它。
	await fill();
	await get(plain('b'));
	before = count.formula;
	await get(probe);
	expect(count.formula).toBe(before + 1);
});
