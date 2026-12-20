import { expect, it } from 'vitest';
import { parseSource } from './source.ts';

const sample = '==重点== $x$ :ruby[汉]\n\n$$\na\n$$';

it('与前台同一套写法：高亮分隔符、公式与指令都按前台的认法出节点，并带原文位置', () => {
	const tree = parseSource(sample);
	if (!tree) throw new Error('不应超出预算');
	const [paragraph, math] = tree.children;
	expect(paragraph?.type).toBe('paragraph');
	const types = paragraph?.type === 'paragraph' ? paragraph.children.map((node) => node.type) : [];
	expect(types).toEqual([
		'gardenDelimiter',
		'text',
		'gardenDelimiter',
		'text',
		'inlineMath',
		'text',
		'textDirective',
	]);
	expect(math?.type).toBe('math');
	expect(math?.position?.start.offset).toBe(sample.indexOf('$$'));
});

it('超出复杂度预算时返回 null，交给调用方整篇按原文处理', () => {
	expect(parseSource('>'.repeat(200))).toBeNull();
});
