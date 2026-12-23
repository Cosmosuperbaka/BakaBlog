import { describe, expect, it } from 'vitest';
import { bareAddresses, webUrl } from './address.ts';

const found = (text: string) => bareAddresses(text).map(({ start, end }) => text.slice(start, end));

describe('裸网址', () => {
	it.each([
		['详见 https://a.com/x。后面', ['https://a.com/x']],
		['详见https://a.com/x（说明）', ['https://a.com/x']],
		['「https://a.com」与“www.b.com”', ['https://a.com', 'www.b.com']],
		['看https://a.com/x就知道', ['https://a.com/x']],
		['见www.a.com，后面', ['www.a.com']],
		['https://a.com/x？a=1', ['https://a.com/x']],
	])('到中文为止：%s', (text, expected) => {
		expect(found(text)).toEqual(expected);
	});

	it.each([
		['见 https://a.com/x. 完', ['https://a.com/x']],
		['(https://a.com/x)', ['https://a.com/x']],
		['https://a.com/x_(y) 完', ['https://a.com/x_(y)']],
		['https://a.com/?a=1&b=2&amp; 完', ['https://a.com/?a=1&b=2']],
		['**https://a.com/x_y**', ['https://a.com/x_y']],
		['[甲 https://a.com](/x)', ['https://a.com']],
		['a<https://a.com>', ['https://a.com>']],
	])('末尾的标点与多出来的括号不算：%s', (text, expected) => {
		expect(found(text)).toEqual(expected);
	});

	it.each([
		'以 https://开头的地址',
		'xhttps://a.com',
		'awww.a.com',
		'http://a_b.com',
		'只写 www.',
		'me@localhost',
	])('不是网址：%s', (text) => {
		expect(found(text)).toEqual([]);
	});

	it('给出会指向的地址', () => {
		const hrefs = bareAddresses('HTTPS://A.com、www.a.com 与 me@a.com，www.me@a.com');
		expect(hrefs.map(({ href }) => href)).toEqual([
			'https://A.com',
			'http://www.a.com',
			'mailto:me@a.com',
			'mailto:www.me@a.com',
		]);
	});

	it('畸形的长串只扫一遍', () => {
		const size = 200_000;
		const started = performance.now();
		for (const piece of ['http://', 'www.', 'a@', 'a.', ')', '&a;', 'www.a.com)'])
			bareAddresses(`https://a.com/${piece.repeat(size / piece.length)}`);
		expect(performance.now() - started).toBeLessThan(2000);
	});
});

describe('能用的地址', () => {
	it.each(['https://a.com', 'http://a.com/甲', '/posts/a/', '#x', 'a/b'])('%s 能用', (value) => {
		expect(webUrl(value)).toBeDefined();
	});
	it.each([
		'',
		' ',
		'javascript:alert(1)',
		'http:a.com',
		'ftp://a.com',
		'https://a b',
		'mailto:a@b.c',
	])('「%s」不能用', (value) => {
		expect(webUrl(value)).toBeUndefined();
	});
	it('邮箱只在允许时能用', () => {
		expect(webUrl('mailto:a@b.c', true)?.protocol).toBe('mailto:');
	});
});
