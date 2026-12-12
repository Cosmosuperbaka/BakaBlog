import { describe, expect, it } from 'vitest';
import { expandTemplate, filterSlash, slashItems } from './slash';

const ids = (query: string) => filterSlash(slashItems, query).map((item) => item.id);

describe('斜杠菜单筛选', () => {
	it('没有输入时列出全部，顺序不变', () => {
		expect(ids('')).toEqual(slashItems.map((item) => item.id));
		expect(ids('   ')).toHaveLength(slashItems.length);
	});

	it('中文名字的开头排在最前', () => {
		expect(ids('二级')[0]).toBe('h2');
		expect(ids('引用').slice(0, 2)).toEqual(['quote', 'quote-credit']);
	});

	it('英文别名与拼音首字母都能找到', () => {
		expect(ids('table')[0]).toBe('table');
		expect(ids('bg')[0]).toBe('table');
		expect(ids('gs')[0]).toBe('math');
		expect(ids('jiaozhu')[0]).toBe('footnote');
		expect(ids('fn')[0]).toBe('footnote');
	});

	it('常见的叫法也能找到', () => {
		expect(ids('警告')[0]).toBe('callout-warning');
		expect(ids('jg')[0]).toBe('callout-warning');
		expect(ids('注释')[0]).toBe('footnote');
	});

	it('大小写不敏感，完全匹配别名排在只是开头相同的前面', () => {
		expect(ids('H2')[0]).toBe('h2');
		expect(ids('sp')).toEqual(expect.arrayContaining(['bilibili', 'youtube']));
		expect(ids('sp').indexOf('bilibili')).toBeLessThan(ids('sp').indexOf('spoiler'));
	});

	it('字母按顺序出现也算，但排在后面', () => {
		const result = ids('fgx');
		expect(result[0]).toBe('hr');
		const loose = ids('dmk');
		expect(loose[0]).toBe('code');
	});

	it('名字里含有的排在别名之前', () => {
		const result = ids('列表');
		expect(result.slice(0, 3)).toEqual(['ul', 'ol', 'task']);
	});

	it('找不到时返回空', () => {
		expect(ids('不存在的写法')).toEqual([]);
		expect(ids('zzzz')).toEqual([]);
	});
});

describe('模板展开', () => {
	it('尖括号标出要选中的文字', () => {
		expect(expandTemplate('## ⟨标题⟩')).toEqual({ text: '## 标题', from: 3, to: 5 });
	});

	it('没有标记时光标落在末尾', () => {
		expect(expandTemplate('---')).toEqual({ text: '---', from: 3, to: 3 });
	});

	it('多行模板里的选区按整段计算', () => {
		const { text, from, to } = expandTemplate('```⟨语言⟩\n代码\n```');
		expect(text).toBe('```语言\n代码\n```');
		expect(text.slice(from, to)).toBe('语言');
	});
});
