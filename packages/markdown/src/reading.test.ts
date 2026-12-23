import { describe, expect, it } from 'vitest';
import { lintBody } from './lint.ts';
import { readBody } from './reading.ts';

const words = (markdown: string) => readBody(markdown).stats.words;

describe('字数', () => {
	it('汉字按字计，西文与数字按词计', () => {
		expect(words('浪高 2.5 米，用了八年的 X100。')).toBe(10);
		expect(words('Java**Script** 与 don’t')).toBe(3);
	});

	it('不计代码、公式、链接地址与标签', () => {
		const body = [
			'正文`inline code`一句。',
			'```ts',
			'const ignored = true;',
			'```',
			'$$ a^2',
			'+ b^2 $$',
			'看[这里](https://example.com/very/long/path)，价格是 $x$ 元<br>。',
			'',
			'见 https://example.com/a ，<https://example.com/b>，按<kbd>键</kbd>。<!-- 注释 -->',
			'',
			'- ```sh',
			'  不算',
			'  ```',
			'- 算',
			'',
			'<details><summary>点开</summary>',
			'',
			'[^1]: 脚注',
		].join('\n');
		expect(words(body)).toBe('正文一句看这里价格是元见按键算点开脚注'.length);
	});

	it('成对的标记与注音的读音不算字，金额照算', () => {
		expect(words('==重点==与||遮住||，{漢字|かんじ}')).toBe(7);
		expect(words('落单的 == 与 {缺')).toBe(5);
		expect(words('从 $5 涨到 $10')).toBe(5);
	});

	it('提示块的标记不算字，标题照算', () => {
		expect(words('> [!NOTE] 标题\n> 内容')).toBe(4);
		expect(words('> [!INFO] 标题')).toBe(3);
	});

	it('换行标签隔开前后两个词', () => {
		expect(words('one<br>two')).toBe(2);
		expect(words('one<!-- a > b -->two')).toBe(1);
	});

	it('没有闭合的围栏一直算到文末', () => {
		expect(words('前文\n```\n代码里的字\n还是代码')).toBe(2);
	});

	it('数出图片，替代文字算进字数', () => {
		const { stats } = readBody(
			'![海边](/media/a/b.jpg "满潮")\n\n![](/media/a/c.jpg)\n\n![图][p]\n\n[p]: /media/a/d.jpg',
		);
		expect(stats).toMatchObject({ images: 3, words: 3 });
	});

	it('阅读时间至少一分钟，西文比汉字读得慢', () => {
		const minutes = (markdown: string) => readBody(markdown).stats.readingMinutes;
		expect(minutes('短')).toBe(1);
		expect(minutes('字'.repeat(2000))).toBe(5);
		expect(minutes('word '.repeat(1150))).toBe(5);
		expect(minutes('字'.repeat(1000) + ' word'.repeat(575))).toBe(5);
	});

	it('写得太复杂、解析不了时按纯文本算', () => {
		expect(readBody(`${'> '.repeat(200)}正文`)).toMatchObject({
			plain: { reason: 'depth', line: 1 },
			stats: { words: 2 },
		});
	});
});

describe('标题', () => {
	const sections = (markdown: string) =>
		readBody(markdown).sections.map(({ depth, text, line }) => [depth, text, line]);

	it('取读者看得到的字与行号，跳过代码与公式', () => {
		expect(
			sections(
				[
					'## 一、**落叶** `code` {漢字|かんじ}',
					'',
					'### [照料](/x)的顺序[^1] ##',
					'',
					'```sh',
					'# 注释',
					'```',
					'$$',
					'# 不是标题',
					'$$',
					'小标题',
					'---',
					'',
					'- 列表',
					'---',
					'> ## 引用里的',
				].join('\n'),
			),
		).toEqual([
			[2, '一、落叶 code 漢字', 1],
			[3, '照料的顺序[^1]', 3],
			[2, '小标题', 11],
			[2, '引用里的', 16],
		]);
	});

	it('没有字的标题不进大纲，但照样占一个编号', () => {
		expect(readBody('## \n\n## `` ``\n\n## section').sections).toEqual([
			{ depth: 2, text: 'section', id: 'section-2', line: 5 },
		]);
	});

	it('锚点与前台一致，同名的往后编号', () => {
		expect(readBody('## 海\n\n## 海\n\n## fn-1').sections.map(({ id }) => id)).toEqual([
			'海',
			'海-1',
			'section-fn-1',
		]);
	});
});

it('畸形的长文不会成倍变慢', () => {
	const context = { mediaPaths: new Set<string>(), postSlugs: new Set<string>() };
	const units = [
		...['[', '![', '[a](', '](', '<', '` ', '$$a', '==', '{a|', '*a_', '**重点**的字，', '《,'],
		...['a\n=\n', '> a\n\n', '- a\n\nb\n\n', '\n1、', '|a|\n', '\n:::', '<u>'],
		...['$\\a ', '[a](/ ', '[^a]', '字    ', '>    ', '##字\n', '[a]: 字\n\n', '    字\n\na\n\n'],
	];
	for (const unit of units) {
		const body = unit.repeat(60_000 / unit.length);
		// 按本线程用掉的处理器时间算，机器忙不忙都一样。
		const before = process.threadCpuUsage();
		lintBody(readBody(body), context);
		expect(process.threadCpuUsage(before).user / 1000, JSON.stringify(unit)).toBeLessThan(3000);
	}
}, 60_000);
