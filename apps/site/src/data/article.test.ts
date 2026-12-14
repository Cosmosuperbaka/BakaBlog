import { expect, it } from 'vitest';
import { decorateBody } from './article.ts';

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
		'<h2 id="整段">整段<a class="md-anchor" href="#整段" aria-label="本节链接" data-pagefind-ignore="">#</a></h2>',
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

it('公式的 MathML 与边注不进搜索索引', () => {
	const { html } = decorateBody(
		'<p>见<span class="katex"><span class="katex-mathml"><math></math></span><span class="katex-html">x</span></span><sup><a href="#fn-1" data-footnote-ref>1</a></sup></p><section class="md-footnotes"><ol><li id="fn-1"><p>注一。</p></li></ol></section>',
		'tech',
	);
	expect(html).toContain('<span class="katex-mathml" data-pagefind-ignore="">');
	expect(html).not.toContain('<span class="katex-html" data-pagefind-ignore');
	expect(html).toMatch(/<aside class="ui-sidenote"[^>]*data-pagefind-ignore/u);
});
