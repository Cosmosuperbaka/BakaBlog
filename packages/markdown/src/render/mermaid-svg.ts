import type { Element, ElementContent, Properties } from 'hast';
import { toString as plainText } from 'hast-util-to-string';
import { parseFragment } from './html.ts';

const kinds = new Map<string, [string, string]>([
	['flowchart-v2', ['flowchart', '流程图']],
	['sequence', ['sequence', '时序图']],
	['stateDiagram', ['state', '状态图']],
	['classDiagram', ['class', '类图']],
	['er', ['er', '实体关系图']],
]);

const shapes = new Set(['rect', 'circle', 'ellipse', 'line', 'path', 'polygon', 'polyline']);
const numbers = new Set('x y x1 x2 y1 y2 cx cy r rx ry width height dx dy'.split(' '));
const numeric = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i;
const geometry = new Map([
	['d', /^[Mm][MmZzLlHhVvCcSsQqTtAaEe\d.,+\s-]+$/],
	['points', /^[\d.,+\seE-]+$/],
	['transform', /^(?:(?:translate|scale|rotate|matrix)\([\d.,+\seE-]+\)\s*)+$/],
	['textAnchor', /^(?:start|middle|end)$/],
	['xmlSpace', /^preserve$/],
	['strokeLineCap', /^(?:butt|round|square)$/],
	['strokeLineJoin', /^(?:round|bevel|miter)$/],
]);

// 只复制几何和定位。箭头由插件直接画出，不需要 id、引用、资源或可交互属性。
function attributes(input: Properties) {
	const output: Properties = {};
	for (const [key, value] of Object.entries(input)) {
		if (typeof value === 'string' && (numbers.has(key) ? numeric : geometry.get(key))?.test(value))
			output[key] = value;
		if (
			key === 'strokeDashArray' &&
			Array.isArray(value) &&
			value.every((n) => numeric.test(String(n)))
		)
			output[key] = value.map(String);
	}
	return output;
}

function roles(node: Element, edge: boolean) {
	const { tagName, properties } = node;
	const classes = Array.isArray(properties.className) ? properties.className : [];
	const has = (...names: string[]) => names.some((name) => classes.includes(name));
	const result: string[] = [];
	if (tagName === 'g') {
		if (has('note', 'statediagram-note', 'note-over', 'note-left', 'note-right'))
			result.push('note');
		else if (has('node')) result.push('node');
		else if (has('cluster', 'statediagram-cluster', 'box', 'fragment')) result.push('group');
		else if (has('actor-man')) result.push('actor');
		else if (has('participant')) result.push('participant');
		else if (has('edgeLabel', 'edgeTerminals')) result.push('label');
	}
	if (tagName === 'text') {
		result.push('text');
		if (has('messageText')) result.push('label');
	}
	if (has('marker', 'arrowhead')) result.push('arrow');
	else if (shapes.has(tagName)) {
		if (has('actor-line')) result.push('lifeline');
		else if (edge && (tagName === 'path' || tagName === 'line')) result.push('edge');
		else if (has('divider')) result.push('divider');
		else if (has('state-start', 'end-state-inner')) result.push('dot');
		else if (classes.some((name) => /^activation\d+$/.test(String(name))))
			result.push('activation');
	}
	if (shapes.has(tagName) && properties.fill === 'none') result.push('open');
	return result.map((role) => `md-mermaid-${role}`);
}

type Measure = (text: string) => number;

// 实体的字段按估算字宽居中定位，估得越宽就偏得越多。换算回左端，各行才对得齐。
function alignField(node: Element, properties: Properties, measure: Measure) {
	const classes = node.properties.className;
	if (!Array.isArray(classes) || properties.textAnchor !== 'middle') return;
	if (!classes.some((name) => String(name).startsWith('attribute-'))) return;
	properties.x = String(Number(properties.x) - measure(plainText(node)) / 2);
	properties.textAnchor = 'start';
}

function children(parent: Element, measure: Measure, depth = 0, edge = false): ElementContent[] {
	if (depth > 64) throw new Error('图表层级过深');
	const output: ElementContent[] = [];
	const label = parent.tagName === 'text' || parent.tagName === 'tspan';
	for (const child of parent.children) {
		if (child.type === 'text' && label) output.push({ type: 'text', value: child.value });
		if (child.type !== 'element') continue;
		const { tagName } = child;
		if (tagName === 'a') {
			// 只展开链接包裹的图形，不能丢掉整个可点击节点。
			output.push(...children({ ...parent, children: child.children }, measure, depth + 1, edge));
			continue;
		}
		if (label ? tagName !== 'tspan' : !shapes.has(tagName) && tagName !== 'g' && tagName !== 'text')
			continue;
		const properties = attributes(child.properties);
		const className = roles(child, edge);
		if (className.length) properties.className = className;
		if (tagName === 'text') alignField(child, properties, measure);
		const classes = child.properties.className;
		const line =
			Array.isArray(classes) &&
			classes.some((name) => ['edge', 'transition', 'message'].includes(String(name)));
		const content = shapes.has(tagName) ? [] : children(child, measure, depth + 1, line);
		if (tagName === 'g' && !content.length) continue;
		output.push({ type: 'element', tagName, properties, children: content });
	}
	return output;
}

function description(svg: Element, name: string) {
	const element = svg.children.find((child) => child.type === 'element' && child.tagName === name);
	if (element?.type !== 'element') return '';
	return element.children
		.map((child) => (child.type === 'text' ? child.value : ''))
		.join('')
		.trim();
}

export function diagramSvg(markup: string, diagramType: string, measure: Measure): Element {
	const kind = kinds.get(diagramType);
	const [root, extra] = parseFragment(markup);
	if (!kind || root?.type !== 'element' || root.tagName !== 'svg' || extra)
		throw new Error('图表格式异常');
	const viewBox = String(root.properties.viewBox).split(/\s+/).map(Number);
	const [, , width, height] = viewBox;
	if (
		viewBox.length !== 4 ||
		!viewBox.every(Number.isFinite) ||
		!width ||
		!height ||
		width < 0 ||
		height < 0
	)
		throw new Error('图表尺寸异常');
	const content = children(root, measure);
	if (!content.length) throw new Error('图表没有内容');
	const title = description(root, 'title') || kind[1];
	const desc = description(root, 'desc');
	if (desc)
		content.unshift({
			type: 'element',
			tagName: 'desc',
			properties: {},
			children: [{ type: 'text', value: desc }],
		});
	return {
		type: 'element',
		tagName: 'svg',
		properties: {
			className: [`md-mermaid-${kind[0]}`],
			viewBox: viewBox.join(' '),
			width,
			height,
			role: 'img',
			ariaLabel: title,
		},
		children: content,
	};
}
