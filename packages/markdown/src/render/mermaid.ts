import { createMermaid, type IntegratorOptions } from '@mermaid-js/mermaid-base';
import { limits } from './budget.ts';
import { diagramSvg } from './mermaid-svg.ts';

// 取思源宋体常规字重的西文字宽上界，再向上留量，图里的字都用这一档。
// 不依赖画布、系统字体或字体加载时机，构建与预览采用相同的断行。
// 源码中的 classDef 也能指定字号，不能照它缩小测量值。
const size = 16;
function textWidth(text: string) {
	let em = 0;
	for (const char of text) {
		if (char === 'W') em += 1.1;
		else if (/[Mm@%]/.test(char)) em += 1;
		else if (/[A-Z&w]/.test(char)) em += 0.9;
		else if (/[iljtfr !'.,:;()|]/.test(char)) em += 0.5;
		else if (/[ -~]/.test(char)) em += 0.75;
		else em += 1;
	}
	return em * size;
}
const measurer: NonNullable<IntegratorOptions['measurer']> = {
	id: 'bakablog',
	width: textWidth,
	metrics() {
		return { ascent: size, descent: size * 0.35, lineHeight: size * 1.35 };
	},
};

const compact = { minNodeWidth: 48, nodeSpacing: 36, rankSpacing: 36 };
const mermaid = createMermaid();
mermaid.initialize({
	securityLevel: 'strict',
	linkSchemes: [],
	fontSize: size,
	themeVariables: { fontSize: `${size}px` },
	// 默认的方框与间距按西文长标签留宽，两个字的节点也很宽，横排几步就超出版心。
	flowchart: compact,
	state: compact,
	sequence: { diagramMarginX: 8, diagramMarginY: 8, actorMargin: 40, width: 112, height: 48 },
	measurer,
	limits: {
		maxSourceLength: limits.mermaidChars,
		maxNodes: 300,
		maxEdges: 500,
		maxDepth: 24,
		maxOutputLength: 1_000_000,
	},
});
const ready = mermaid.registerPlugins([
	{ id: 'flowchart', loader: () => import('@mermaid-js/diagram-flowchart').then((m) => m.default) },
	{ id: 'sequence', loader: () => import('@mermaid-js/diagram-sequence').then((m) => m.default) },
	{ id: 'state', loader: () => import('@mermaid-js/diagram-state').then((m) => m.default) },
	{ id: 'class', loader: () => import('@mermaid-js/diagram-class').then((m) => m.default) },
	{ id: 'er', loader: () => import('@mermaid-js/diagram-er').then((m) => m.default) },
]);

// 清空配置而保留行、列偏移。注释和指令可以出现在前置配置之前。
function withoutConfig(source: string) {
	const lines = source
		.replace(/\r\n?/g, '\n')
		.replace(/%%\{[\s\S]*?\}%%/g, (part) => part.replace(/[^\n]/g, ' '))
		.split('\n');
	let front = false;
	for (const [index, line] of lines.entries()) {
		const value = line.trim();
		if (value === '---') front = !front;
		else if (!front && value && !value.startsWith('%%')) break;
		lines[index] = '';
	}
	const body = lines.join('\n');
	if (front || body.includes('%%{')) throw new Error('图表配置未闭合');
	return body;
}

export async function renderDiagram(source: string) {
	await ready;
	const { svg, diagramType } = await mermaid.render('diagram', withoutConfig(source));
	return diagramSvg(svg, diagramType, textWidth);
}
