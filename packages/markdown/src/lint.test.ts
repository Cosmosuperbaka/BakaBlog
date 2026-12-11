import { lintIssueSchema } from '@bakablog/contract';
import { describe, expect, it } from 'vitest';
import { lintPost } from './lint.ts';

const context = {
	mediaPaths: new Set(['/media/m1/sea.jpg']),
	postSlugs: new Set(['hello']),
};
const lint = (body: string, extra: { summary?: string; tags?: string[] } = {}) =>
	lintPost({ summary: '摘要', tags: ['标签'], body, ...extra }, context);
const codes = (body: string) => lint(body).map((issue) => issue.code);

describe('发布前检查', () => {
	it('没有问题时不报任何东西', () => {
		expect(lint('## 小节\n\n正文，一切正常。![海](/media/m1/sea.jpg#wide "图注")')).toEqual([]);
	});

	it('空正文、缺摘要与缺标签', () => {
		expect(lint('', { summary: ' ', tags: [] }).map((issue) => [issue.level, issue.code])).toEqual([
			['error', 'body-empty'],
			['warning', 'summary-missing'],
			['hint', 'tags-missing'],
		]);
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
		expect(codes('![图](https://example.com/a.png)')).toEqual(['image-external']);
	});

	it('一级标题与跳级', () => {
		expect(codes('# 标题')).toEqual(['heading-h1']);
		expect(codes('## 二级\n\n#### 四级\n\n### 三级')).toEqual(['heading-skip']);
	});

	it('汉字之间的半角标点与点号省略号', () => {
		expect(codes('你好,世界')).toEqual(['punct-halfwidth']);
		expect(codes('然后...就没有然后了')).toEqual(['punct-ellipsis']);
		expect(codes('Hello, world. 版本 1.2.3，时间 10:30，比例 1:2。')).toEqual([]);
	});

	it('代码、公式与地址里的内容不检查', () => {
		const body = [
			'```md',
			'# 一级标题',
			'![](/media/none/x.png)',
			'你好,世界',
			'```',
			'行内`你好,世界`与 $a,b$ 都不算，[链接](https://example.com/?a=你,好)也不算。',
		].join('\n');
		expect(lint(body)).toEqual([]);
	});
});
