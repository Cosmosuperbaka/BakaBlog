import type { Nodes } from 'mdast';
import { toString as plainText } from 'mdast-util-to-string';
import { visit } from 'unist-util-visit';
import { expect, it } from 'vitest';
import { parseSource } from '../source.ts';

/** 顶层各块：公式给出内容，别的给出类型与文字。 */
const blocks = (parent: Nodes | null) =>
	parent && 'children' in parent
		? parent.children.map((node) =>
				node.type === 'math' ? { math: node.value } : `${node.type} ${plainText(node)}`,
			)
		: [];
const formulas = (markdown: string) => {
	const found: string[] = [];
	visit(parseSource(markdown) as Nodes, 'inlineMath', (node: { value: string }) => {
		found.push(node.value);
	});
	return found;
};

it.each([
	['另起一行写', '$$\na\n$$\n\n后', [{ math: 'a' }, 'paragraph 后']],
	['中间可以空行', '$$\na\n\nb\n$$', [{ math: 'a\n\nb' }]],
	[
		'接着 $$ 写，结尾跟在最后一行',
		'$$a = b \\\\\n+ c$$\n\n后\n\n## 标题',
		[{ math: 'a = b \\\\\n+ c' }, 'paragraph 后', 'heading 标题'],
	],
	['接着 $$ 写，结尾单独一行', '$$ x = 1\n= y\n$$\n后', [{ math: 'x = 1\n= y' }, 'paragraph 后']],
	['结尾跟在最后一行', '$$\n- a\n> b $$  \n后', [{ math: '- a\n> b' }, 'paragraph 后']],
	['紧跟在段落后面', '设\n$$ a\n+ b $$\n则', ['paragraph 设', { math: 'a\n+ b' }, 'paragraph 则']],
	['回车换行', '$$ a\r\nb\r\n$$\r\n后', [{ math: 'a\r\nb' }, 'paragraph 后']],
	['里面有单个 $', '$$\n\\text{设 $x$}\n$$', [{ math: '\\text{设 $x$}' }]],
	['写成一行', '设\n$$a$$\n则', ['paragraph 设', { math: 'a' }, 'paragraph 则']],
	['一行里有两个', '$$a$$ $$b$$', ['paragraph a b']],
	['内容是空的', '$$\n\n$$\n后', [{ math: '' }, 'paragraph 后']],
	['结尾前面是全角空格', '$$\na　$$', [{ math: 'a　' }]],
	['没有结尾', '$$\na\n\n## 标题', ['paragraph $$\na', 'heading 标题']],
	['说的是符号', '$$ 是定界符\n\n$$\na\n$$', ['paragraph $$ 是定界符', { math: 'a' }]],
	['空了行就不算', '$$ a\n\nb $$', ['paragraph $$ a', 'paragraph b $$']],
	['结尾后面还有字', '$$\na$$ 后', ['paragraph \na 后']],
])('块级公式：%s', (_, markdown, expected) => {
	expect(blocks(parseSource(markdown))).toEqual(expected);
});

it('引用与列表里的块级公式不带上外层的标记', () => {
	const inside = (markdown: string) => {
		const outer = parseSource(markdown)?.children[0];
		return blocks(outer?.type === 'list' ? (outer.children[0] as Nodes) : (outer ?? null));
	};
	expect(inside('> $$ a\n> + b\n>    $$\n> 后')).toEqual([{ math: 'a\n+ b' }, 'paragraph 后']);
	expect(inside('- 设\n\n  $$\n  a\n  + b $$\n\n  后')).toEqual([
		'paragraph 设',
		{ math: 'a\n+ b' },
		'paragraph 后',
	]);
	// 第二行少了 `>`，不属于引用里的公式。
	expect(blocks(parseSource('> $$ a\nb $$'))).toEqual(['blockquote a', 'paragraph b $$']);
});

it.each([
	['$E = mc^2$ 与价格$x$中文', ['E = mc^2', 'x']],
	['H$_2$O、x$^2$、10$^{-3}$、2$\\pi$', ['_2', '^2', '^{-3}', '\\pi']],
	['甲 $$ a + b $$ 乙，$$c$$', [' a + b ', 'c']],
	['$a\nb$', ['a\nb']],
	['$\\$5 \\times 3$', ['\\$5 \\times 3']],
	['$\\text{若 \\textbf{甲}，则}$', ['\\text{若 \\textbf{甲}，则}']],
	['|甲|乙|\n|-|-|\n|$a$|$b|', ['a']],
	// 货币与变量名。
	['从 $5 涨到 $10，再到 $20', []],
	['月费$9.9/月，年费$99/年', []],
	['从$5涨到$10', []],
	['It costs $5 to $10', []],
	['花了 20$，又花了 30$；20$又花了30$', []],
	['$HOME，$PATH', []],
	['单价$5，总价$x$', ['x']],
	['美元（$）兑日元（$）', []],
	['\\$a$ 与 $b\\$', []],
	['$ a$ 与 $b $', []],
	['前一段 $a\n\n后一段 b$', []],
])('行内公式：%s', (markdown, expected) => {
	expect(formulas(markdown)).toEqual(expected);
});

it('不成对的 $ 再多也不拖慢', () => {
	for (const unit of ['$a ', '$$a ', '$$\n', '$$a\n', '$a $$b ', '$5，', '\\$'])
		expect(parseSource(unit.repeat(Math.ceil(40_000 / unit.length)))).not.toBeNull();
	const sizes = Array.from({ length: 280 }, (_, i) => `${'$'.repeat(i + 1)}a`).join(' ');
	expect(formulas(sizes)).toEqual([]);
}, 10_000);
