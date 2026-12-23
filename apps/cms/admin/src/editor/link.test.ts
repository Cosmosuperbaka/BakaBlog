import { describe, expect, it } from 'vitest';
import { completeLink, linkFromPaste, linkProblem, linkTarget } from './link.ts';

describe('补全地址', () => {
	it.each([
		['example.com', 'https://example.com'],
		[' example.com/a?b#c ', 'https://example.com/a?b#c'],
		['example.com:8080/a', 'https://example.com:8080/a'],
		['例子.中国', 'https://例子.中国'],
		['me@example.com', 'mailto:me@example.com'],
		['http://example.com', 'http://example.com'],
		['/posts/a/', '/posts/a/'],
		['#小节', '#小节'],
		['第1.2节', '第1.2节'],
		['', ''],
	])('%s 补成 %s', (value, expected) => expect(completeLink(value)).toBe(expected));
});

describe('地址能不能用', () => {
	it.each([
		'https://example.com/a b',
		'mailto:me@example.com',
		'/posts/a/',
		'#小节',
		'//example.com',
	])('%s 可以', (url) => expect(linkProblem(url)).toBeNull());
	it.each(['', '例子 有空格', 'posts/a', 'javascript:alert(1)', 'ftp://example.com', 'https://'])(
		'%s 不行，说得出原因',
		(url) => expect(linkProblem(url)).toMatch(/。$/),
	);
});

it('站内页面到前台打开，媒体留在后台，别的站照原样，页内锚点与邮箱不另开', () => {
	const reader = 'https://blog.example.com';
	expect(linkTarget('/posts/a/', reader)).toBe('https://blog.example.com/posts/a/');
	expect(linkTarget('/posts/a/', null)).toBeNull();
	expect(linkTarget('/media/2026/a.png', reader)).toBe('/media/2026/a.png');
	expect(linkTarget('https://example.com/a', null)).toBe('https://example.com/a');
	for (const url of ['#fn-1', 'mailto:me@example.com', 'posts/a', 'javascript:alert(1)'])
		expect(linkTarget(url, reader)).toBeNull();
});

it('选中文字再粘贴网址才成链接，选中的本身是网址或跨了行就照常粘贴', () => {
	expect(linkFromPaste('这里', ' https://example.com/a\n')).toBe('https://example.com/a');
	expect(linkFromPaste('写信', 'mailto:me@example.com')).toBe('mailto:me@example.com');
	expect(linkFromPaste('https://example.com', 'https://example.org')).toBeNull();
	expect(linkFromPaste('甲\n乙', 'https://example.com')).toBeNull();
	expect(linkFromPaste('', 'https://example.com')).toBeNull();
	expect(linkFromPaste('这里', '看 https://example.com')).toBeNull();
	expect(linkFromPaste('这里', 'javascript:alert(1)')).toBeNull();
});
