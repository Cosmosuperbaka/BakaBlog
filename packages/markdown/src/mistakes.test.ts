import { lintIssueSchema } from '@bakablog/contract';
import { describe, expect, it } from 'vitest';
import { lintBody } from './lint.ts';
import type { MistakeKind } from './mistakes.ts';
import { readBody } from './reading.ts';

const context = { mediaPaths: new Set<string>(), postSlugs: new Set<string>() };
const found = (body: string) =>
	readBody(body).mistakes.map(({ kind, line, text }) => [kind, line, text]);

describe('写坏了的地方', () => {
	it.each<[MistakeKind, string, [line: number, text: string][]]>([
		[
			'bold-unpaired',
			'前\n**重点 **后',
			[
				[2, '**'],
				[2, '**'],
			],
		],
		// 方括号没合上时，网址是解析完才补成链接的，后面的行号不能乱。
		[
			'bold-unpaired',
			'前 [注\n见 https://a.example/\\_ 与 **重点 **',
			[
				[2, '**'],
				[2, '**'],
			],
		],
		['callout-unknown', '> [!INFO] 标题\n> 内容', [[1, 'INFO']]],
		['code-indented', '前\n\n    这一段开头空了四格。', [[3, '']]],
		['container-unclosed', ':::details[甲]\n内容\n\n## 后文', [[1, 'details']]],
		// 里面一层收了尾，外面一层没有。
		['container-unclosed', '::::details\n:::poem\n一行\n:::', [[1, 'details']]],
		['container-unclosed', '::::details\n:::poem\n一行\n:::\n', [[1, 'details']]],
		['definition-hidden', '[小明]: 你好', [[1, '[小明]: 你好']]],
		['directive-unknown', ':::detail\n内容\n:::', [[1, ':::detail']]],
		['directive-unknown', '前\n:::details 标题\n内容', [[2, ':::details 标题']]],
		['directive-unknown', '前\n\n> ::: details\n> 内容', [[3, '::: details']]],
		['directive-unknown', ':::poem\n一行\n:::\n\n:::', [[5, ':::']]],
		['directive-unknown', '::youtube{id=bad}', [[1, '::youtube{id=bad}']]],
		['fence-info', '```ts filename="a.ts"\na\n```', [[1, 'filename="a.ts"']]],
		['fence-info', '```ts title="a.ts\na\n```', [[1, 'title="a.ts']]],
		['fence-language', '```zig\na\n```\n\n```Zig\nb\n```', [[1, 'zig']]],
		['fence-unclosed', '前\n\n````js\na\n```\n\n后', [[3, '````']]],
		['fence-unclosed', '- ```\n  a\n\n后', [[1, '```']]],
		['fence-unclosed', '```', [[1, '```']]],
		['fence-unclosed', '````js\na\n```', [[1, '````']]],
		[
			'footnote-undefined',
			'前\n见[^1]与[^注]。',
			[
				[2, '[^1]'],
				[2, '[^注]'],
			],
		],
		['footnote-unused', '前\n\n[^甲]: 注释', [[3, '[^甲]']]],
		['heading-space', '##小节\n正文', [[1, '##']]],
		['heading-space', '正文\n###**小节**', [[2, '###']]],
		['heading-underline', '一句话。\n---', [[1, '']]],
		['heading-underline', '> 前。\n> 一句话！\n> ---', [[1, '']]],
		[
			'html-unsupported',
			'前<u>线</u><u>线</u>\n\n<p>\n<Center>\n中\n</Center>\n</p>',
			[
				[1, 'u'],
				[3, 'p'],
				[4, 'center'],
			],
		],
		['html-unsupported', '前 <details> 后', [[1, 'details']]],
		['link-malformed', '前\n[文](https://a.example/b c)', [[2, '[文](https:']]],
		['link-malformed', '[**文**]（https://a.example）', [[1, '[文]（https:']]],
		['link-malformed', '![图](/media/a/b c.png)', [[1, '[图](/']]],
		['list-space', '前\n1.甲\n2.乙', [[2, '1.甲']]],
		['list-space', '-甲\n-乙', [[1, '-甲']]],
		['list-space', '1、甲\n2、乙\n3、丙', [[1, '1、甲']]],
		[
			'math-loose',
			'前\n$ \\frac12 $ 与 $x^2，y$',
			[
				[2, '$ \\frac12 $'],
				[2, '$x^2，y$'],
			],
		],
		['math-unpaired', '前\n\n$$\na = b\n\n后', [[3, '$$']]],
		['table-malformed', '前\n| 甲 | 乙 |\n| 丙 | 丁 |', [[2, '| 甲 | 乙 |']]],
	])('%s：%j', (kind, body, places) => {
		expect(found(body)).toEqual(places.map(([line, text]) => [kind, line, text]));
	});

	it.each([
		'> [!NOTE] 标题\n> 内容\n\n> [!tip]\n> 内容\n\n> \\[!INFO] 普通引用',
		'::::details[甲]\n:::poem\n1、一行\n2、一行\n:::\n内容\n::::',
		'> ```js\n> a\n> ```\n\n- ~~~\n  b\n  ~~~~',
		'    const indented = true;',
		'```ts{1}\na\n```\n\n```txt title=a.txt\na\n```\n\n```mermaid\ngraph TD\n```\n\n```{1}\na\n```',
		'::bilibili{id=BV1xx411c7mD}\n\n::youtube{id=dQw4w9WgXcQ}',
		'见[^1]。\n\n[^1]: 注释',
		'[甲]: https://example.com/a\n[乙]: /about/\n[丙]: example.com\n[丁]: 图.png\n\n![图][丁]',
		'## 小节\n\n小标题\n---\n\n一句话。\n\n---\n\n大标题。\n===',
		'<kbd>Ctrl</kbd> 与 H<sub>2</sub>O<br>\n\n<details>\n<summary>甲</summary>\n\n乙\n\n</details>',
		'\\[文](https://a.example/b c)、\\*\\*星\\*\\*、\\$\\$、\\[^1]、`[^1]`、`**`',
		'a *** b，\\** 星，\\$$',
		'[文](https://a.example)（见下文）与 数组[0]（从零数起）',
		'从 $5 涨到 $10，变量 $foo_bar 和 $baz_qux，温差：\n-5 度\n-3 度',
		'1. 甲\n2. 乙\n\n- 丙\n- 丁\n\n1、单独一行',
		'| 甲 |\n| --- |\n| 乙 |\n\n| 单独一行 |',
		'#周末 #随笔',
	])('写对的不报：%j', (body) => {
		expect(found(body)).toEqual([]);
	});

	it('里外冒号一样多时，里面的结尾先收掉外面那块', () => {
		expect(found(':::details\n:::poem\n一行\n:::\n内容\n:::')).toEqual([
			['container-unclosed', 2, 'poem'],
			['directive-unknown', 6, ':::'],
		]);
	});

	it('指令写错时说清楚错在哪里', () => {
		const said = (body: string) => lintBody(readBody(body), context).map(({ message }) => message);
		expect(said(':::details 标题')).toEqual([expect.stringContaining(':::details[标题]')]);
		expect(said('::: details')).toEqual([expect.stringContaining('不能有空格')]);
		expect(said('前\n\n:::')).toEqual([expect.stringContaining('多出一行')]);
		expect(said('::bilibili{id=1}')).toEqual([expect.stringContaining('::bilibili{id=1}')]);
	});

	it('每一种都有说明，长短合乎契约，同一行同一种只说一次', () => {
		const long = '𠮷'.repeat(400);
		const issues = lintBody(
			readBody(
				[
					`> [!${'𠮷'.repeat(40)}]`,
					`**${long} **`,
					'',
					`:::details ${long}`,
					'',
					`${'`'.repeat(400)}${long} ${long}`,
				].join('\n'),
			),
			context,
		);
		expect(issues.map(({ code, line }) => [code, line])).toEqual([
			['callout-unknown', 1],
			['bold-unpaired', 2],
			['directive-unknown', 4],
			['fence-unclosed', 6],
			['fence-info', 6],
			['fence-language', 6],
		]);
		for (const issue of issues) {
			expect(lintIssueSchema.parse(issue)).toEqual(issue);
			expect(issue.message.isWellFormed()).toBe(true);
		}
	});
});
