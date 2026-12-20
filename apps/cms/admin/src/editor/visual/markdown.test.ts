import { readFileSync } from 'node:fs';
import type { Node } from 'prosemirror-model';
import { describe, expect, it } from 'vitest';
import { readMarkdown, writeMarkdown } from './markdown.ts';
import { schema } from './schema.ts';

const fixture = (name: string) =>
	readFileSync(new URL(`../../../../../site/fixtures/${name}.md`, import.meta.url), 'utf8');

const sample = `# 一级标题

开头一段，带 **着重**、*强调*、~~删除~~、\`代码\` 和 [链接](https://example.com "说明")。
软换行之后的第二行，还有脚注[^a]与公式 $x^2$。\\
硬换行之后。

> 普通引用，
> 两行。
>
> ——出处

> [!tip] 小技巧
> 正文第一段。
>
> - 列表里的一项

1. 第一项
2. 第二项
   - 嵌套
   - [x] 已完成

* 松散列表

* 第二项

\`\`\`ts title="src/a.ts"
const a = 1;
\`\`\`

![替代文字](/media/abc/x.png "图注")

---

| 表 | 格 |
| -- | -- |
| 1  | 2  |

$$
E = mc^2
$$

:::note
指令块
:::

==高亮== 与 ||遮罩||，以及 {注音|zhù yīn}。

[^a]: 脚注正文。
`;

const cases = {
	compose: fixture('compose'),
	sea: fixture('sea'),
	about: fixture('about'),
	sample,
};

/** 去掉原文记录，迫使每一块都重新生成。 */
const regenerate = (doc: Node) => writeMarkdown(null, doc);

describe('原样往返', () => {
	it.each(Object.entries(cases))('%s：没改动时逐字不变', (_, markdown) => {
		const source = readMarkdown(markdown);
		expect(writeMarkdown(source, source.doc)).toBe(markdown);
	});

	it.each(Object.entries(cases))('%s：全部重新生成后再读，文档结构不变', (_, markdown) => {
		const { doc } = readMarkdown(markdown);
		const again = readMarkdown(regenerate(doc)).doc;
		expect(again.toJSON()).toEqual(doc.toJSON());
	});

	it('空正文得到一个空段落，写回仍为空', () => {
		const source = readMarkdown('');
		expect(source.doc.childCount).toBe(1);
		expect(writeMarkdown(source, source.doc)).toBe('');
	});
});

describe('只改一处', () => {
	it('改动的块重新生成，其余块、空行与缩进照原样', () => {
		const markdown = 'para  one\n\n\n*  odd   list*\n\n```\ncode\n```\n';
		const source = readMarkdown(markdown);
		const edited = source.doc.copy(
			source.doc.content.replaceChild(
				0,
				schema.nodes.paragraph.create(null, schema.text('第一段')),
			),
		);
		const out = writeMarkdown(source, edited);
		expect(out).toBe('第一段\n\n\n*  odd   list*\n\n```\ncode\n```\n');
	});

	it('移动顶层块后，原来不相邻的块之间用一个空行分开', () => {
		const source = readMarkdown('甲\n\n\n\n乙\n\n丙');
		const [a, b, c] = [0, 1, 2].map((i) => source.doc.child(i));
		const moved = schema.nodes.doc.create(null, [c as Node, a as Node, b as Node]);
		expect(writeMarkdown(source, moved)).toBe('丙\n\n甲\n\n\n\n乙');
	});
});

describe('转义', () => {
	const paragraph = (text: string) =>
		schema.nodes.doc.create(null, schema.nodes.paragraph.create(null, schema.text(text)));

	it.each([
		'星号 * 下划线 _ 反引号 ` 方括号 [ ] 尖括号 < > 花括号 { } 美元 $ 波浪 ~ 反斜杠 \\',
		'==不是高亮== ||不是遮罩|| 时间 10:30，note:abc，&amp; &#38;',
		'# 不是标题',
		'> 不是引用',
		'- 不是列表',
		'+ 也不是',
		'1. 不是有序列表',
		'2) 也不是',
		'=== 不是下划线',
	])('普通文字「%s」写出再读回不变', (text) => {
		const doc = paragraph(text);
		expect(readMarkdown(regenerate(doc)).doc.toJSON()).toEqual(doc.toJSON());
	});

	it('着重开头的空白挪到分隔符外，相邻同样式的文字共用一对分隔符', () => {
		const strong = schema.marks.strong.create();
		const em = schema.marks.em.create();
		const doc = schema.nodes.doc.create(
			null,
			schema.nodes.paragraph.create(null, [
				schema.text('前'),
				schema.text(' 粗 ', [strong]),
				schema.text('粗斜', [strong, em]),
				schema.text('后'),
			]),
		);
		const out = regenerate(doc);
		expect(out).toBe('前 **粗 *粗斜***后\n');
		const settled = schema.nodes.doc.create(
			null,
			schema.nodes.paragraph.create(null, [
				schema.text('前 '),
				schema.text('粗 ', [strong]),
				schema.text('粗斜', [strong, em]),
				schema.text('后'),
			]),
		);
		expect(readMarkdown(out).doc.toJSON()).toEqual(settled.toJSON());
	});

	it('行内代码按内容里的反引号加长围栏', () => {
		const code = schema.marks.code.create();
		const doc = schema.nodes.doc.create(
			null,
			schema.nodes.paragraph.create(null, schema.text('a `b` c', [code])),
		);
		expect(regenerate(doc)).toBe('``a `b` c``\n');
		expect(readMarkdown(regenerate(doc)).doc.toJSON()).toEqual(doc.toJSON());
	});

	it('代码块按内容里的反引号加长围栏，带文件名', () => {
		const doc = schema.nodes.doc.create(
			null,
			schema.nodes.code_block.create({ lang: 'md', title: 'a.md' }, schema.text('```\nx\n```')),
		);
		expect(regenerate(doc)).toBe('````md title="a.md"\n```\nx\n```\n````\n');
		expect(readMarkdown(regenerate(doc)).doc.toJSON()).toEqual(doc.toJSON());
	});
});

describe('认不出的写法', () => {
	it('表格、公式块、指令与脚注定义整块保留为原文', () => {
		const { doc } = readMarkdown(sample);
		const raws: string[] = [];
		doc.forEach((node) => {
			if (node.type.name === 'raw') raws.push(node.textContent.split('\n')[0] as string);
		});
		expect(raws).toEqual(['| 表 | 格 |', '$$', ':::note', '[^a]: 脚注正文。']);
	});

	it('容器里有认不出的块或跨行的原文片段时，整个容器保留为原文', () => {
		for (const markdown of [
			'- 项\n\n  | a |\n  | - |\n',
			'> 引用 <span\n> title="x">跨行</span>',
		]) {
			const { doc } = readMarkdown(markdown);
			expect(doc.child(0).type.name).toBe('raw');
			expect(doc.child(0).textContent).toBe(markdown.trimEnd());
		}
	});

	it('行内的脚注、公式与高亮分隔符成为原文片段', () => {
		const { doc } = readMarkdown('甲[^a]乙 $x$ ==丙==\n\n[^a]: 注');
		const pieces: string[] = [];
		doc.child(0).forEach((node) => {
			if (node.type.name === 'raw_inline') pieces.push(node.attrs.text);
		});
		expect(pieces).toEqual(['[^a]', '$x$', '==', '==']);
	});

	it('提示框只收纯文字标题，标题里有写法时整块保留原文', () => {
		expect(readMarkdown('> [!note] 标题\n> 正文').doc.child(0).attrs).toEqual({
			kind: 'note',
			title: '标题',
		});
		expect(readMarkdown('> [!note] **粗**标题\n> 正文').doc.child(0).type.name).toBe('raw');
	});
});
