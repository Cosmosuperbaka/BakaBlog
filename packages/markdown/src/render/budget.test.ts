import { execFileSync } from 'node:child_process';
import { toString as plainText } from 'hast-util-to-string';
import { expect, it } from 'vitest';
import { excerpt, limits } from './index.ts';
import { checkedRenderer, elements, fragment, only } from './test-tree.ts';

const { render } = checkedRenderer();

/** 另开进程渲染：同步死循环不会拖住测试线程，调用栈也和构建时一样大。 */
function renderApart(sources: string[]): string[] {
	const entry = new URL('./index.ts', import.meta.url).href;
	const program = `import {createRenderer} from ${JSON.stringify(entry)};
		import {readFileSync} from 'node:fs';
		const renderer = createRenderer();
		const results = [];
		for (const source of JSON.parse(readFileSync(0, 'utf8')))
			results.push((await renderer.render(source)).html);
		console.log(JSON.stringify(results));`;
	const output = execFileSync(process.execPath, ['--input-type=module', '-e', program], {
		input: JSON.stringify(sources),
		encoding: 'utf8',
		timeout: 50_000,
	});
	return JSON.parse(output);
}

it('混合嵌套、未定义脚注、字面代码以及降级源码的行尾', async () => {
	const mixed = `${'> '.repeat(limits.depth - 1)}- a`;
	expect((await render(mixed)).html).not.toContain('md-plain');
	expect((await render(`> ${mixed}`)).html).toContain('data-reason="depth"');
	const deep = `${':::details\n'.repeat(limits.depth + 1)}字`;
	expect((await render(deep)).html).toContain('data-reason="depth"');
	const open = '[^1]'.repeat(limits.footnoteRefs + 1);
	expect((await render(open)).html).toBe(`<p>${open}</p>`);
	const links = '[^版本](/a) '.repeat(limits.footnoteRefs + 1);
	expect(elements(fragment((await render(links)).html), 'a')).toHaveLength(limits.footnoteRefs + 1);
	const calls = `${'[^x]'.repeat(100)}\n\n`.repeat(limits.footnoteCandidates / 100);
	expect((await render(calls)).html).not.toContain('md-plain');
	expect((await render(`${calls}[^x]`)).html).toContain('data-reason="footnote-candidates"');
	expect((await render(`~~~\n${open}\n${'>'.repeat(200)}\n~~~`)).features.code).toBe(true);
	for (const lineEnd of ['\n', '\r\n']) {
		const original = lineEnd + '>'.repeat(limits.depth + 1);
		expect(plainText(only(fragment((await render(original)).html), 'pre'))).toBe(original);
	}
});
const empty = {
	code: false,
	math: false,
	mermaid: false,
	video: false,
	spoiler: false,
	footnotes: false,
	gallery: false,
	table: false,
};
const cases = [
	['depth', limits.depth, (n: number) => `${'>'.repeat(n)} 原文<&`],
	['depth', limits.depth, (n: number) => `${'**'.repeat(n)}原文<&${'**'.repeat(n)}`],
	['depth', limits.depth, (n: number) => `${'<kbd>'.repeat(n)}原文<&`],
	['depth', limits.depth, (n: number) => `<details>\n\n*${'<sub>'.repeat(n - 2)}原文<&*`],
	['footnotes', limits.footnoteRefs, (n: number) => `${'文[^1]'.repeat(n)}\n\n[^1]: 注`],
	['definitions', limits.definitions, (n: number) => `${'[a]: /x\n'.repeat(n)}\n[文][a]`],
] as const;
it.each(cases)('整篇预算 %s', async (reason, max, make) => {
	const ok = make(max);
	const result = await render(ok);
	expect(elements(fragment(result.html), 'pre')).toHaveLength(0);
	expect(excerpt(ok, 2)).toContain(reason === 'depth' ? '原' : '文');
	const md = make(max + 1);
	const limited = await render(md);
	const root = fragment(limited.html);
	expect(root.children).toHaveLength(1);
	const pre = only(root, 'pre');
	expect(pre.properties).toEqual({ className: ['md-plain'], dataReason: reason });
	expect(pre.children.map((n) => n.type === 'text' && n.value)).toEqual([md]);
	expect(limited.features).toEqual(empty);
	expect(limited.headings).toEqual([]);
	expect(excerpt(md, 100)).toBe('');
});

const table = (rows: number, cols: number) =>
	[
		`${'|头'.repeat(cols)}|`,
		`${'|-'.repeat(cols)}|`,
		...Array.from({ length: rows - 1 }, () => '|值|'),
	].join('\n');
it.each([
	['行列积', limits.tableCells, (n: number) => table(n, 1)],
	['表头宽', limits.tableColumns, (n: number) => table(2, n)],
] as const)(
	'表格预算 %s',
	async (_, max, make) => {
		for (const n of [max, max + 1]) {
			const source = make(n);
			const result = await render(`之前\n\n${source}\n\n之后`);
			const tree = fragment(result.html);
			expect(elements(tree, 'p').map(plainText)).toEqual(['之前', '之后']);
			expect(result.features.table).toBe(n === max);
			if (n === max)
				expect(elements(only(tree, 'table'), 'tr')).toHaveLength(source.split('\n').length - 1);
			else {
				const pre = only(tree, 'pre');
				expect(pre.properties).toEqual({ className: ['md-plain'], dataReason: 'table' });
				expect(plainText(pre)).toBe(source);
			}
		}
	},
	20_000,
);

it.each([
	['代码行', limits.codeLines, (n: number) => Array.from({ length: n }, () => 'x').join('\n')],
	['代码字符', limits.codeChars, (n: number) => 'x'.repeat(n)],
] as const)(
	'高亮预算 %s',
	async (_, max, make) => {
		for (const n of [max, max + 1]) {
			const value = make(n);
			const tree = fragment((await render(`~~~ts\n${value}\n~~~`)).html);
			const pre = only(tree, 'pre');
			expect(pre.properties.style !== undefined).toBe(n === max);
			expect(pre.properties.className).toEqual(['shiki']);
			expect(plainText(only(pre, 'code'))).toBe(value);
		}
	},
	20_000,
);

it('公式正负尺寸、正尺寸钳制和宏展开上限', async () => {
	const tallMatrix = `\\begin{matrix}${Array(85).fill('x').join('\\\\')}\\end{matrix}`;
	for (const formula of ['a\\kern-101em b', '\\rule[-101em]{1em}{1em}', tallMatrix]) {
		expect((await render(`$${formula}$`)).html).toBe(
			`<p><span class="md-math-inline" data-error="">${formula}</span></p>`,
		);
	}
	expect((await render('$a\\kern-100em b$')).html).toContain('margin-right:-100em');
	for (const size of [2, limits.mathSize, limits.mathSize + 1])
		expect((await render(`$\\rule{${size}em}{1em}$`)).html).toContain(
			`border-right-width:${Math.min(size, limits.mathSize)}em;border-top-width:1em;`,
		);
	const macro = '\\def\\a{x}';
	for (const n of [limits.mathExpand, limits.mathExpand + 1]) {
		const result = await render(`$${macro}${Array(n).fill('\\a').join(' ')}$`);
		expect(result.html.includes('data-error')).toBe(n > limits.mathExpand);
	}
});

it('太长与括号套得太深的公式显示源码', async () => {
	const braces = (n: number) => `${'{'.repeat(n)}x${'}'.repeat(n)}`;
	const failed = ['x'.repeat(limits.mathChars + 1), braces(1000), braces(3900)];
	expect(renderApart(failed.map((formula) => `$${formula}$`))).toEqual(
		failed.map((formula) => `<p><span class="md-math-inline" data-error="">${formula}</span></p>`),
	);
	for (const formula of ['x'.repeat(limits.mathChars), braces(100)])
		expect((await render(`$${formula}$`)).html).not.toContain('data-error');
}, 60_000);

it('一段里的标记太密时整篇按原文', async () => {
	for (const unit of ['*a ', 'a_ ', '~~a ', ']('])
		expect((await render(unit.repeat(30_000))).html, unit).toContain('data-reason="marks"');
});

it('分开写的标签再多也不算嵌套', async () => {
	for (const text of ['按 <kbd>Ctrl</kbd> 与 </kbd><kbd>C</kbd>。', '按 <kbd>Ctrl\n\n'])
		expect((await render(text.repeat(limits.depth + 1))).html).not.toContain('md-plain');
	// 前面多写的结束标签不能抵掉后面的嵌套。
	const nested = '</kbd>'.repeat(50) + '<kbd>'.repeat(limits.depth + 1);
	expect((await render(nested)).html).toContain('data-reason="depth"');
});

it('文末超限表格在根级、引用与列表里都不会卡死', () => {
	const [head, rule] = table(1, limits.tableColumns + 1).split('\n');
	const cases = [
		{ first: '', next: '', parent: null },
		{ first: '> ', next: '> ', parent: 'blockquote' },
		{ first: '- ', next: '  ', parent: 'li' },
	].flatMap(({ first, next, parent }) => {
		const body = `${head}\n${next}${rule}`;
		return ['', '\n'].map((ending) => ({ source: first + body + ending, body, parent }));
	});
	const results = renderApart(cases.map(({ source }) => source));
	expect(results).toHaveLength(cases.length);
	for (const [i, { body, parent }] of cases.entries()) {
		const tree = fragment(results[i] ?? '');
		const pre = only(parent ? only(tree, parent) : tree, 'pre');
		expect(pre.properties.dataReason).toBe('table');
		expect(plainText(pre)).toBe(body);
	}
});
it('文末定义超限，整篇与表格降级都替换空字符', async () => {
	expect(
		(
			await render(
				Array(limits.definitions + 1)
					.fill('[a]: /x')
					.join('\n'),
			)
		).html,
	).toContain('data-reason="definitions"');
	for (const md of [
		`${'>'.repeat(limits.depth + 1)}<kbd>&原\0`,
		table(2, limits.tableColumns + 1).replace('值', '原\0'),
	]) {
		expect(plainText(only(fragment((await render(md)).html), 'pre'))).toBe(
			md.replaceAll('\0', '�'),
		);
	}
});
