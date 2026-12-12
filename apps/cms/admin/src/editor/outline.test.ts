import { describe, expect, it } from 'vitest';
import { currentSection, outline } from './outline';

describe('大纲', () => {
	it('取标题文字与行号，去掉行内标记', () => {
		const source = '开头\n\n## 一、**落叶**\n\n### [照料](/x)的顺序 ##\n';
		expect(outline(source)).toEqual([
			{ depth: 2, text: '一、落叶', line: 3 },
			{ depth: 3, text: '照料的顺序', line: 5 },
		]);
	});

	it('跳过代码块与公式块里的井号', () => {
		const source = '```sh\n# 注释\n```\n\n$$\n# 不是标题\n$$\n\n## 真的标题';
		expect(outline(source).map((item) => item.text)).toEqual(['真的标题']);
	});

	it('认得下划线式标题，但列表项下面的横线不算', () => {
		const source = '大标题\n===\n\n小标题\n---\n\n- 列表\n---';
		expect(outline(source)).toEqual([
			{ depth: 1, text: '大标题', line: 1 },
			{ depth: 2, text: '小标题', line: 4 },
		]);
	});

	it('光标所在章节取之前最近的标题', () => {
		const items = outline('## 甲\n\n正文\n\n## 乙\n\n正文');
		expect(currentSection(items, 1)).toBe(0);
		expect(currentSection(items, 4)).toBe(0);
		expect(currentSection(items, 6)).toBe(1);
		expect(currentSection(outline('正文\n## 甲'), 1)).toBe(-1);
	});
});
