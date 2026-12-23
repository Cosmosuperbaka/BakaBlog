import { readFileSync } from 'node:fs';
import type { Mark, Node } from 'prosemirror-model';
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

const { nodes, marks } = schema;
const strong = marks.strong.create();
const em = marks.em.create();
const strike = marks.strike.create();
const code = marks.code.create();
const link = (href: string, title = '') => marks.link.create({ href, title });
const text = (value: string, ...styles: Mark[]) => schema.text(value, styles);
const doc = (...blocks: Node[]) => nodes.doc.create(null, blocks);
const p = (...children: (string | Node)[]) =>
	nodes.paragraph.create(
		null,
		children.map((child) => (typeof child === 'string' ? text(child) : child)),
	);
const item = (checked: boolean | null, ...blocks: Node[]) =>
	nodes.list_item.create({ checked }, blocks);
const bullets = (tight: boolean, ...items: Node[]) => nodes.bullet_list.create({ tight }, items);
const callout = (title: string, ...blocks: Node[]) =>
	nodes.callout.create({ kind: 'note', title }, blocks);
const br = nodes.hard_break.create();

describe('文字怎么写出来', () => {
	it.each<[string, Node, string]>([
		['网址后面接着中文', p('详见 https://a.com/x_y。后面'), '详见 https://a.com/x_y。后面'],
		[
			'字就是网址的链接',
			p('详见', text('https://a.com/x', link('https://a.com/x')), '。'),
			'详见https://a.com/x。',
		],
		[
			'字就是网址的链接紧跟着西文',
			p(text('https://a.com/x', link('https://a.com/x')), 'abc'),
			'<https://a.com/x>abc',
		],
		[
			'网址里有汉字',
			p(text('https://a.com/排版', link('https://a.com/排版'))),
			'<https://a.com/排版>',
		],
		[
			'网址里有空格',
			p(text('https://a.com/a b', link('https://a.com/a b'))),
			'[https://a.com/a b](<https://a.com/a b>)',
		],
		[
			'别处要转义时，网址仍一字不动',
			p('*甲* 见 https://a.com/a*b'),
			'\\*甲\\* 见 https://a.com/a*b',
		],
		[
			'省了协议的网址与邮箱',
			p(
				text('www.a.com', link('http://www.a.com')),
				'，',
				text('me@a.com', link('mailto:me@a.com')),
			),
			'www.a.com，me@a.com',
		],
		[
			'字与网址不同的链接',
			p(text('https://a.com', link('https://b.com'))),
			'[https://a.com](https://b.com)',
		],
		['带说明的链接', p(text('甲', link('/a b', '说 "明"'))), '[甲](</a b> "说 \\"明\\"")'],
		[
			'平常的标点',
			p('10:30 出发，2 * 3 * 4，snake_case，a[0]，$5 起，C:\\dir，1 < 2，甲|乙'),
			'10:30 出发，2 * 3 * 4，snake_case，a[0]，$5 起，C:\\dir，1 < 2，甲|乙',
		],
		['会读成强调的星号', p('*甲* 与 **乙**'), '\\*甲\\* 与 \\*\\*乙\\*\\*'],
		['会读成列表的行首', p('1. 不是列表'), '1\\. 不是列表'],
		['标题里的行首', nodes.heading.create({ level: 2 }, text('1. 引言')), '## 1. 引言'],
		['标题末尾的井号', nodes.heading.create({ level: 2 }, text('写 C #')), '## 写 C \\#'],
		[
			'标题里的换行',
			nodes.heading.create({ level: 2 }, [text('甲'), br, text('乙\n丙')]),
			'## 甲 乙 丙',
		],
		['只有空白带着格式', p('甲', text(' ', strong), '乙'), '甲 乙'],
		['格式两头的空白', p('前', text(' 粗 ', strong), '后'), '前 **粗** 后'],
		['先结束粗、后结束斜', p(text('甲', strong, em), text('乙', em)), '***甲**乙*'],
		['先结束斜、后结束粗', p(text('甲', strong, em), text('乙', strong)), '***甲*乙**'],
		[
			'后开始的格式先结束',
			p(text('甲', strong), text('乙', strong, strike), '丙'),
			'**甲~~乙~~**丙',
		],
		['格式跨过硬换行', p(text('甲', strong), br, text('乙', strong)), '**甲\\\n乙**'],
		['段落两头的硬换行', p(br, '甲', br), '甲'],
		['行尾的空格', p('甲  \n乙'), '甲\n乙'],
		['标点收尾的西文强调', p(text('foo.', strong), 'bar'), '**foo.**&#x62;ar'],
		['行内代码里的反引号', p(text('a `b` c', code)), '``a `b` c``'],
	])('%s', (_, block, expected) => {
		expect(regenerate(doc(block))).toBe(`${expected}\n`);
		// 写出来的再读一遍、再写一遍，不能越写越多。
		expect(regenerate(readMarkdown(expected).doc)).toBe(`${expected}\n`);
	});

	it.each([
		'星号 * 下划线 _ 反引号 ` 方括号 [ ] 尖括号 < > 花括号 { } 美元 $ 波浪 ~ 反斜杠 \\',
		'==不是高亮== ||不是遮罩|| {不是|注音} 参考:文档[甲]，&amp; &#38; ![图] <b>',
		'# 不是标题',
		'> 不是引用',
		'- 不是列表',
		'+ 也不是',
		'2) 也不是',
		'甲\n===',
		'甲\n---',
		'| 甲 | 乙 |\n| - | - |',
		'::video{id=x}',
		'[^1]: 不是注释',
		'<div>',
		'    不是代码',
	])('普通文字「%s」写出再读回不变', (value) => {
		const { doc: back } = readMarkdown(regenerate(doc(p(value))));
		expect(back.childCount).toBe(1);
		expect(back.child(0).type.name).toBe('paragraph');
		expect(back.textContent).toBe(value.trim());
		back.child(0).forEach((child) => {
			expect(child.isText && !child.marks.length).toBe(true);
		});
	});

	it('随手拼出来的段落，写出再读回一字不差', () => {
		const words =
			'甲乙|。|，|foo|1. |- |# |> |https://a.com/x_y|www.a.com|me@a.com|*|**|_|__|`|~~|==|\\|\\||{|}|[|]|(|)|!|\\\\|$|<b>|&amp;|:::|"| |\n'
				.split(/(?<!\\)\|/)
				.map((word) => word.replace(/\\(.)/g, '$1'));
		let seed = 7;
		const pick = <T>(list: readonly T[]) => {
			seed = (seed * 1664525 + 1013904223) >>> 0;
			return list[seed % list.length] as T;
		};
		const styles = [[], [], [], [strong], [em], [strong, em], [strike], [link('/x')]];
		for (let round = 0; round < 500; round++) {
			const children = Array.from({ length: 1 + (round % 4) }, () =>
				text(Array.from({ length: 1 + (round % 5) }, () => pick(words)).join(''), ...pick(styles)),
			);
			// 空行会另起一段，段落里不会有。
			const paragraph = p(...children);
			const value = paragraph.textContent.replace(/[ \n]*\n[ \n]*/g, '\n').trim();
			if (value !== paragraph.textContent) continue;
			const out = regenerate(doc(paragraph));
			expect(readMarkdown(out).doc.textContent, out).toBe(value);
		}
	});
});

describe('块怎么写出来', () => {
	it.each<[string, Node[], string]>([
		[
			'紧挨着的两个列表换一种标记',
			[bullets(true, item(null, p('甲'))), bullets(true, item(null, p('乙')))],
			'- 甲\n\n* 乙',
		],
		[
			'紧凑列表里套列表与引用',
			[
				bullets(
					true,
					item(null, p('甲'), bullets(true, item(null, p('乙')))),
					item(null, p('丙'), nodes.blockquote.create(null, p('丁'))),
				),
			],
			'- 甲\n  - 乙\n- 丙\n  > 丁',
		],
		[
			'一项里有两段的列表是松散的',
			[bullets(false, item(null, p('甲'), p('乙')), item(null, p('丙')))],
			'- 甲\n\n  乙\n\n- 丙',
		],
		[
			'勾选框与看着像勾选框的字',
			[bullets(true, item(true, p('甲')), item(null, p('[x] 乙')), item(false, p()))],
			'- [x] 甲\n- \\[x] 乙\n- [ ]',
		],
		['提示框标题里的冒号', [callout('note:abc 10:30', p('文'))], '> [!NOTE] note:abc 10:30\n> 文'],
		['提示框标题里的星号', [callout('**甲**', p('文'))], '> [!NOTE] \\*\\*甲\\*\\*\n> 文'],
		['提示框标题下面是一行等号', [callout('甲', p('==='))], '> [!NOTE] 甲\n> \\==='],
		[
			'提示框里先是图片',
			[callout('甲', nodes.figure.create({ src: '/a.png', alt: '', title: '' }))],
			'> [!NOTE] 甲\n> ![](/a.png)',
		],
		[
			'提示框里先是不从一数起的列表',
			[callout('甲', nodes.ordered_list.create({ start: 3, tight: true }, item(null, p('乙'))))],
			'> [!NOTE] 甲\n>\n> 3. 乙',
		],
		['以提示框记号开头的引用', [nodes.blockquote.create(null, p('[!note] 甲'))], '> \\[!note] 甲'],
		[
			'图片的替代文字与说明',
			[nodes.figure.create({ src: '/a b.png', alt: 'a [b] *c*', title: '说 "明"' })],
			'![a \\[b\\] \\*c\\*](</a b.png> "说 \\"明\\"")',
		],
		[
			'没写语言、有文件名的代码',
			[nodes.code_block.create({ lang: '', title: 'a "b".ts' }, text('x'))],
			'```title="a \\"b\\".ts"\nx\n```',
		],
		[
			'文件名里的反引号',
			[nodes.code_block.create({ lang: 'sh', title: '写 `$` 的' }, text('x'))],
			'```sh title="写 &#96;$&#96; 的"\nx\n```',
		],
		[
			'代码里的反引号',
			[nodes.code_block.create({ lang: 'md', title: 'a.md' }, text('```\nx\n```'))],
			'````md title="a.md"\n```\nx\n```\n````',
		],
	])('%s', (_, blocks, expected) => {
		const made = doc(...blocks);
		expect(regenerate(made)).toBe(`${expected}\n`);
		expect(readMarkdown(expected).doc.toJSON()).toEqual(made.toJSON());
	});

	it('紧凑列表里有一处非空行不可时，整个列表写成松散的', () => {
		const list = (tight: boolean) =>
			doc(bullets(tight, item(null, p('甲'), p('乙')), item(null, p('丙'))));
		expect(regenerate(list(true))).toBe(regenerate(list(false)));
	});

	it('代码块的文件名不论用哪种引号都认；标了强调行、写了别的的留作原文', () => {
		const read = (info: string) => readMarkdown(`\`\`\`${info}\nx\n\`\`\``).doc.child(0);
		for (const title of ['"a.ts"', "'a.ts'", 'a.ts'])
			expect(read(`ts title=${title}`).attrs).toMatchObject({ lang: 'ts', title: 'a.ts' });
		for (const info of ['ts {1}', 'ts{1}', 'ts copy', 'ts title="a.ts', 'a\\\\b'])
			expect(read(info).type.name).toBe('raw');
	});

	it('有没有对应的脚注，同样的方括号写法不同', () => {
		const note = readMarkdown('[^甲]: 注').doc.child(0);
		expect(regenerate(doc(p('见[^甲]')))).toBe('见[^甲]\n');
		expect(regenerate(doc(p('见[^甲]'), note))).toBe('见\\[^甲]\n\n[^甲]: 注\n');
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
