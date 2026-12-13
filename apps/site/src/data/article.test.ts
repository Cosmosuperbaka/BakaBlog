import { expect, it } from 'vitest';
import {
	decorateBody,
	flowerMonth,
	hanDate,
	monthAlias,
	numericDate,
	transitionNames,
} from './article.ts';

const footnoted = [
	'<p>第一段。</p>',
	'<p>引用一处<sup><a href="#fn-1" id="fnref-1" data-footnote-ref aria-describedby="fn-label">1</a></sup>，再引一处<sup><a href="#fn-2" id="fnref-2" data-footnote-ref>2</a></sup>。</p>',
	'<ul><li>列表里也有<sup><a href="#fn-1" id="fnref-1-2" data-footnote-ref>1</a></sup></li></ul>',
	'<section data-footnotes class="md-footnotes"><h2 id="fn-label">注释</h2><ol>',
	'<li id="fn-1"><p>注一，见 <a href="https://example.com">这里</a>。 <a href="#fnref-1" data-footnote-backref aria-label="返回">↩</a></p></li>',
	'<li id="fn-2"><p>注二。<a href="#fnref-2" data-footnote-backref>↩</a></p></li>',
	'</ol></section>',
].join('\n');

it('生活向的第一段首字包进金笺，引号连同后一个字', () => {
	expect(decorateBody('<p>台风过境。</p><p>次段。</p>', 'life').html).toBe(
		'<p><span class="md-dropcap">台</span>风过境。</p><p>次段。</p>',
	);
	expect(decorateBody('<p>“你好。”</p>', 'life').html).toContain(
		'<span class="md-dropcap">“你</span>好。”',
	);
});

it('技术向、非段落开头、非汉字开头都不做首字', () => {
	expect(decorateBody('<p>台风。</p>', 'tech').html).not.toContain('md-dropcap');
	expect(decorateBody('<h2 id="a">题</h2><p>台风。</p>', 'life').html).not.toContain('md-dropcap');
	expect(decorateBody('<p>X100 的快门。</p>', 'life').html).not.toContain('md-dropcap');
	expect(decorateBody('<p><a href="/">台</a>风。</p>', 'life').html).not.toContain('md-dropcap');
});

it('标题补锚点，注释标题不补；文字即网址的链接加 md-url', () => {
	const { html } = decorateBody(
		'<h2 id="整段">整段</h2><h5 id="x">小</h5><p><a href="https://example.com/a">https://example.com/a</a> <a class="k" href="https://example.com/b">说明</a></p><section class="md-footnotes"><h2 id="fn-label">注释</h2></section>',
		'tech',
	);
	expect(html).toContain(
		'<h2 id="整段">整段<a class="md-anchor" href="#整段" aria-label="本节链接">#</a></h2>',
	);
	expect(html).not.toContain('href="#x"');
	expect(html).not.toContain('href="#fn-label"');
	expect(html).toContain('<a href="https://example.com/a" class="md-url">');
	expect(html).toContain('<a class="k" href="https://example.com/b">');
});

it('每条注释在第一次被引用的那一块之前放一份边注', () => {
	const { html, notes } = decorateBody(footnoted, 'tech');
	expect(notes).toBe(2);
	const [before, after] = html.split('<p>引用一处');
	expect(before).toContain('data-note="fn-1"');
	expect(before).toContain('data-note="fn-2"');
	expect(after).not.toContain('ui-sidenote');
	expect(before).toContain('<span class="ui-sidenote-mark">1</span>');
	expect(before).toContain('aria-hidden="true"');
	// 返回链接与 id 不复制，免得重复；边注里的链接不进键盘顺序。
	expect(before).not.toContain('data-footnote-backref');
	expect(before).not.toContain('id="fn-1"');
	expect(before).toContain('<a href="https://example.com" tabindex="-1">这里</a>');
	expect(html.match(/id="fn-1"/gu)).toHaveLength(1);
});

it('没有注释时原样返回', () => {
	expect(decorateBody('<p>无注。</p>', 'tech')).toEqual({ html: '<p>无注。</p>', notes: 0 });
});

it('日期按站点时区取：生活向写汉字，技术向写数字', () => {
	expect(hanDate('2026-11-23T04:00:00Z', 'Asia/Shanghai')).toBe('二〇二六年十一月廿三日');
	expect(hanDate('2026-12-31T20:00:00Z', 'Asia/Shanghai')).toBe('二〇二七年一月一日');
	expect(hanDate('2026-10-20T04:00:00Z', 'Asia/Shanghai')).toBe('二〇二六年十月二十日');
	expect(hanDate('2026-10-31T04:00:00Z', 'Asia/Shanghai')).toBe('二〇二六年十月卅一日');
	expect(hanDate('2026-10-30T04:00:00Z', 'Asia/Shanghai')).toBe('二〇二六年十月三十日');
	expect(numericDate('2026-12-07T20:00:00Z', 'Asia/Shanghai')).toBe('2026-12-08');
});

it('月令与月份一一对应，越界报错', () => {
	expect(monthAlias(1)).toBe('端月');
	expect(monthAlias(11)).toBe('葭月');
	expect(() => monthAlias(13)).toThrow(RangeError);
});

it('缺画法的月份借最近的已画月份，同样远取前一个月，跨年回绕', () => {
	const drawn = new Set([1, 2, 3, 4, 6, 9]);
	expect(flowerMonth(4, drawn)).toBe(4);
	expect(flowerMonth(5, drawn)).toBe(4);
	expect(flowerMonth(8, drawn)).toBe(9);
	expect(flowerMonth(7, drawn)).toBe(6);
	expect(flowerMonth(12, drawn)).toBe(1);
	expect(flowerMonth(11, drawn)).toBe(9);
	expect(() => flowerMonth(5, new Set())).toThrow();
});

it('共享元素名只含合法的标识符字符，不同文章不重名', () => {
	const names = transitionNames('a b/中');
	expect(names.title).toMatch(/^ui-title-[0-9a-f]+$/u);
	expect(names.flower).toMatch(/^ui-flower-[0-9a-f]+$/u);
	expect(transitionNames('a').title).not.toBe(transitionNames('b').title);
});
