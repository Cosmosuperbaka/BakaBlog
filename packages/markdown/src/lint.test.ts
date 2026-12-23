import { lintIssueSchema } from '@bakablog/contract';
import { describe, expect, it } from 'vitest';
import { type LintInput, lintBody, lintFigures, lintPost } from './lint.ts';
import { readBody } from './reading.ts';

const context = {
	mediaPaths: new Set(['/media/m1/sea.jpg']),
	postSlugs: new Set(['hello']),
};
const lint = (body: string, extra: Partial<LintInput> = {}) =>
	lintPost(
		{ summary: '摘要', tags: ['标签'], cover: { mediaId: 'm1', alt: '海' }, ...extra },
		readBody(body),
		context,
	);
const codes = (body: string) => lint(body).map((issue) => issue.code);

describe('发布前检查', () => {
	it('只试画真正的图表围栏，语法错误指向正文行，其他失败指向开头', async () => {
		const body = [
			'~~~~md',
			'~~~mermaid',
			'错误示例',
			'~~~',
			'~~~~',
			'> ~~~Mermaid',
			'> %%{init: {}}%%',
			'> flowchart TD',
			'> A-->',
			'> ~~~',
			'~~~mermaid',
			'pie',
			'"一个": 1',
			'~~~',
			'~~~mermaid',
			'flowchart LR',
			'甲 --> 乙',
			'~~~',
		].join('\r\n');
		const issues = await lintFigures(readBody(body));
		expect(issues).toEqual([
			{
				level: 'warning',
				code: 'mermaid-render',
				message: expect.stringContaining('语法错误'),
				line: 9,
			},
			{
				level: 'warning',
				code: 'mermaid-render',
				message: expect.stringContaining('不支持'),
				line: 11,
			},
		]);
		for (const issue of issues) expect(lintIssueSchema.parse(issue)).toEqual(issue);
	});

	it('试排每一个公式，排不出来的指向所在的行', async () => {
		const body = [
			'速度 $距离/时间$ 与 $\\frac{1$，',
			'还有 $\\href{https://example.com}{x}$。',
			'',
			'$$',
			'\\begin{align} a &= b \\end{align} % 注释',
			'$$',
			'',
			'> $$\\unknown$$',
			'',
			'## 标题 $\\bad$',
		].join('\n');
		const issues = await lintFigures(readBody(body));
		expect(issues.map(({ code, line }) => [code, line])).toEqual([
			['math-render', 1],
			['math-render', 2],
			['math-render', 8],
			['math-render', 10],
		]);
		expect(issues[0]?.message).toContain('\\frac{1');
	});

	it('没有问题时不报任何东西', () => {
		expect(lint('## 小节\n\n正文，一切正常。![海](/media/m1/sea.jpg#wide "图注")')).toEqual([]);
	});

	it('空正文、缺摘要与缺标签', () => {
		expect(lint('', { summary: ' ', tags: [] }).map((issue) => [issue.level, issue.code])).toEqual([
			['warning', 'summary-missing'],
			['hint', 'tags-missing'],
			['error', 'body-empty'],
		]);
	});

	it('没有封面、封面失效与缺替代文字', () => {
		const cover = (cover: LintInput['cover']) =>
			lint('正文', { cover }).map((issue) => [issue.level, issue.code, issue.line]);
		expect(cover(null)).toEqual([['hint', 'cover-missing', null]]);
		expect(cover({ mediaId: 'm', alt: '海' })).toEqual([['error', 'cover-broken', null]]);
		expect(cover({ mediaId: 'm1', alt: ' ' })).toEqual([['warning', 'cover-alt-missing', null]]);
	});

	it('失效的图片与站内链接是 error，并带行号', () => {
		const issues = lint(
			'第一行\n![图](/media/none/x.png)\n见[旧文](/posts/gone/#part)与[这篇](/posts/hello/)',
		);
		expect(issues).toEqual([
			expect.objectContaining({ level: 'error', code: 'media-missing', line: 2 }),
			expect.objectContaining({ level: 'error', code: 'link-broken', line: 3 }),
		]);
	});

	it('地址再长，提示也在契约的长度上限以内', () => {
		const long = '𠮷'.repeat(400);
		const issues = lint(`![图](/media/none/${long}.png)\n[旧文](/posts/${long}/)`);
		expect(issues.map((issue) => issue.code)).toEqual(['media-missing', 'link-broken']);
		for (const issue of issues) {
			expect(lintIssueSchema.parse(issue)).toEqual(issue);
			expect(issue.message.isWellFormed()).toBe(true);
			expect(issue.message).toContain('…');
		}
	});

	it('图片缺替代文字或引用站外地址', () => {
		expect(codes('![](/media/m1/sea.jpg)')).toEqual(['image-alt-missing']);
		for (const url of [
			'https://example.com/a.png',
			'a.png',
			'/images/a.png',
			'data:image/png,x',
			'',
		])
			expect(lint(`![图](${url})`), url).toMatchObject([
				{ level: 'error', code: 'image-external' },
			]);
	});

	it('地址里的汉字写成原字或百分号编码都找得到', () => {
		const paths = {
			mediaPaths: new Set(['/media/m2/%E6%B5%B7.jpg']),
			postSlugs: new Set<string>(),
		};
		const check = (body: string) => lintBody(readBody(body), paths).map(({ code }) => code);
		expect(check('![图](/media/m2/海.jpg)[图](/media/m2/%E6%B5%B7.jpg#full)')).toEqual([]);
		expect(check('![图](/media/m2/%E6%B5.jpg)')).toEqual(['media-missing']);
	});

	it('用不了的、少了协议的、跳不到的链接', () => {
		const body = [
			'## 海 边',
			'##',
			'[一](javascript:void) [二]() [三](http:/a)',
			'[四](example.com/a) [五](第二节)',
			'[六](#海边) [七](#%E6)',
			'[好](#海-边) [好](#%E6%B5%B7-%E8%BE%B9) [好](#section) [好](#top) [好](#) [好](mailto:a@example.com)',
			'[好](//example.com) [好](/about/) [好](?a) [好](../b/) <https://example.com> www.example.com',
		].join('\n');
		expect(lint(body).map(({ code, line }) => [code, line])).toEqual([
			['link-unusable', 3],
			['link-unusable', 3],
			['link-unusable', 3],
			['link-relative', 4],
			['link-relative', 4],
			['anchor-broken', 5],
			['anchor-broken', 5],
		]);
	});

	it('一级标题与跳级', () => {
		expect(codes('# 标题')).toEqual(['heading-h1']);
		expect(codes('## 二级\n\n#### 四级\n\n### 三级')).toEqual(['heading-skip']);
		expect(lint('### 三级\n\n## 二级')).toMatchObject([
			{ code: 'heading-skip', message: '正文的第一个标题请从二级起。', line: 1 },
		]);
	});

	it('汉字之间的半角标点与点号省略号', () => {
		expect(codes('你好,世界')).toEqual(['punct-halfwidth']);
		expect(codes('然后...就没有然后了')).toEqual(['punct-ellipsis']);
		expect(codes('Hello, world. 版本 1.2.3，时间 10:30，比例 1:2。')).toEqual([]);
	});

	it('代码、公式与地址里的内容不检查，代码块写在哪里都一样', () => {
		const code = ['```md', '# 一级标题', '![](/media/none/x.png)', '你好,世界', '```'];
		const body = [
			...code,
			'行内`你好,世界`与 $a,b$ 都不算，[链接](https://example.com/?a=你,好)也不算。',
			'',
			...code.map((line, i) => (i ? `  ${line}` : `- ${line}`)),
			'',
			...code.map((line) => `> ${line}`),
			'',
			'    ![](/media/none/x.png)',
			'',
			'<!-- 你好,世界',
			'![](/media/none/x.png) -->',
			'',
			'\\[图](/media/none/x.png)',
		].join('\n');
		expect(lint(body)).toEqual([]);
	});

	it('列表里的代码块、引用式地址与下划线标题之后照常检查', () => {
		const body = [
			'- ```js',
			'  a',
			'  ```',
			'',
			'![图][p] ![图](</media/none/a b.png>) [看[这里]](/posts/gone/)',
			'',
			'大标题',
			'===',
			'',
			'你好,**世界**',
			'',
			'[p]: /media/none/x.png',
		].join('\n');
		expect(lint(body).map(({ code, line }) => [code, line])).toEqual([
			['media-missing', 5],
			['media-missing', 5],
			['link-broken', 5],
			['heading-h1', 7],
			['punct-halfwidth', 10],
		]);
	});

	it('行号落在出问题的那一行，不是段落开头', () => {
		const body = [
			'第一行',
			'第二行 **第三行',
			'你好,世界**',
			'',
			'<div>',
			'你好,世界',
			'<!-- a > 你好,世界 -->',
			'</div>',
			'',
			'第四段 [注 https://example.com/a',
			'你好,世界',
		].join('\n');
		expect(lint(body).map(({ code, line }) => [code, line])).toEqual([
			['punct-halfwidth', 3],
			['html-unsupported', 5],
			['punct-halfwidth', 6],
			['punct-halfwidth', 11],
		]);
	});

	it('引用式地址写重了，以先写的为准', () => {
		const body = '![图][p]\n\n[p]: /media/none/x.png\n[p]: https://example.com/x.png';
		expect(codes(body)).toEqual(['media-missing']);
	});

	it('写得太复杂时说明会按原文显示，并指出是哪一行', () => {
		expect(lint(`开头\n\n${'> '.repeat(200)}正文`)).toEqual([
			{
				level: 'error',
				code: 'body-plain',
				message: '这里套了太多层，前台会把整篇按原文显示。',
				line: 3,
			},
		]);
		expect(lint(`开头\n\n${'*a_'.repeat(20_000)}`)).toMatchObject([
			{ code: 'body-plain', line: 3 },
		]);
	});
});
