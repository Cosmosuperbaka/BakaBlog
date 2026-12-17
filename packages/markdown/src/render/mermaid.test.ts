import { toString as plainText } from 'hast-util-to-string';
import { expect, it, vi } from 'vitest';
import { syntaxGuide } from '../guide.ts';
import { limits } from './budget.ts';
import { checkedRenderer, elements, fragment, only } from './test-tree.ts';

const fence = (source: string) => `~~~Mermaid\n${source}\n~~~`;
const { render } = checkedRenderer({ sourceLines: true });
const examples = [
	[
		'flowchart',
		'流程图',
		'flowchart TD\nsubgraph 分组\n甲 -->|标签| 乙\nend',
		['node', 'group', 'label'],
	],
	[
		'sequence',
		'时序图',
		'sequenceDiagram\nactor 读者\n甲->>+乙: 你好\nNote over 乙: 便签\n乙-->>-甲: 回应',
		['participant', 'actor', 'lifeline', 'note', 'activation', 'label'],
	],
	[
		'state',
		'状态图',
		'stateDiagram-v2\n[*] --> 草稿\n草稿 --> 已发布: 发布\nnote right of 草稿: 待改',
		['node', 'label', 'note', 'dot'],
	],
	[
		'class',
		'类图',
		'classDiagram\nAnimal <|-- Dog : 继承\nnote for Dog "犬"',
		['node', 'divider', 'note', 'label', 'open'],
	],
	[
		'er',
		'实体关系图',
		'erDiagram\nCITY ||--o{ HOUSE : 包含\nCITY {\nint id PK\n}',
		['node', 'divider', 'label'],
	],
] as const;

it.each(examples)('%s 有可读图名、几何、语义类和原文行号', async (kind, name, source, roles) => {
	const { html, features } = await render(`开头\n\n${fence(source)}`);
	expect(features).toMatchObject({ mermaid: true, code: false });
	const figure = only(fragment(html), 'figure');
	expect(figure.properties).toEqual({
		className: ['md-mermaid'],
		ariaLabel: '图表',
		tabIndex: 0,
		dataLine: '3',
	});
	const svg = only(figure, 'svg');
	expect(figure.children).toEqual([svg]);
	expect(svg.properties).toMatchObject({
		className: [`md-mermaid-${kind}`],
		role: 'img',
		ariaLabel: name,
	});
	expect(Number(svg.properties.width)).toBeGreaterThan(0);
	for (const role of [...roles, 'text', 'edge', 'arrow'])
		expect(html).toContain(`md-mermaid-${role}`);
	expect(html).not.toMatch(/ (?:id|style|fill|stroke|filter|font-[\w-]+|href|on\w+)=|url\(/);
	expect(syntaxGuide).toContain(name);
});

it('实体的字段逐列左对齐，不随字宽估算左右摇摆', async () => {
	const { html } = await render(
		fence('erDiagram\n文章 {\nint id PK\nstring title\ndate published\n}'),
	);
	const texts = elements(fragment(html), 'text');
	const left = (...values: string[]) =>
		values.map((value) => {
			const field = texts.find((text) => plainText(text) === value);
			expect(field?.properties.textAnchor).toBe('start');
			return Number(field?.properties.x).toFixed(2);
		});
	expect(new Set(left('int', 'string', 'date')).size).toBe(1);
	expect(new Set(left('id', 'title', 'published')).size).toBe(1);
	expect(texts.find((text) => plainText(text) === '文章')?.properties.textAnchor).toBe('middle');
});

it('同一页重复图表无需引用标识，读屏名称优先采用标题，保留多行说明', async () => {
	const source = 'flowchart LR\naccTitle: 屋檐 & 水滴\naccDescr {雨滴\n顺着瓦片流下}\n雨 --> 檐';
	const { html, mermaidSources } = await render([fence(source), fence(source)].join('\n\n'));
	expect(mermaidSources).toEqual([source, source]);
	const diagrams = elements(fragment(html), 'svg');
	expect(diagrams).toHaveLength(2);
	for (const svg of diagrams) {
		expect(svg.properties.ariaLabel).toBe('屋檐 & 水滴');
		expect(plainText(only(svg, 'desc'))).toBe('雨滴\n顺着瓦片流下');
	}
	expect(html).not.toContain(' id=');
});

it.each(['汉字'.repeat(10), 'W'.repeat(18), 'M'.repeat(18)])(
	'按整字宽给长标签断行或扩框 %s',
	async (label) => {
		const { html } = await render(
			fence(`graph TD\nA[${label}]:::small\nclassDef small font-size:4px`),
		);
		const svg = only(fragment(html), 'svg');
		const width = Number(only(svg, 'rect').properties.width);
		const spans = elements(svg, 'tspan');
		const lines = spans.length ? spans : elements(svg, 'text');
		expect(lines.map(plainText).join('')).toBe(label);
		for (const line of lines) expect(width).toBeGreaterThan([...plainText(line)].length * 16);
	},
);

it.each([
	['flowchart TD\nA-->', '第 2 行第 5 列'],
	['pie\n"甲": 1', '不支持'],
	[`graph LR\n甲 --> 乙\n%%${'字'.repeat(limits.mermaidChars)}`, '超过'],
	[`graph TD\n${Array.from({ length: 301 }, (_, i) => `A${i}`).join('\n')}`, '复杂'],
])('失败时完整保留源码并给出原因 %#', async (source, reason) => {
	const { html } = await render(fence(source));
	const figure = only(fragment(html), 'figure');
	expect(figure.properties.dataError).toContain(reason);
	const pre = only(figure, 'pre');
	expect(pre.properties.className).toEqual(['md-mermaid-source']);
	expect(plainText(pre)).toBe(source);
});

it('加载失败只影响这一块，后文和后续渲染仍正常', async () => {
	const renderer = checkedRenderer();
	const source = `${fence('graph TD\nA-->B')}\n\n后文`;
	vi.doMock('./mermaid.ts', () => {
		throw new Error('插件加载异常');
	});
	try {
		const { html } = await renderer.render(source);
		expect(html).toContain('data-error="图表渲染失败"');
		expect(html).toContain('md-mermaid-source');
		expect(html).toContain('<p>后文</p>');
	} finally {
		vi.doUnmock('./mermaid.ts');
	}
	expect((await renderer.render(source)).html).toContain('<svg');
});
