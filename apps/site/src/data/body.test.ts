import { expect, it } from 'vitest';
import { decoratePost as decorate, splitAbout } from './body.ts';

const decoratePost = (html: string) => decorate(html).html;

const end = '<span class="md-end" aria-hidden="true" data-pagefind-ignore=""> ■</span>';

it('首段的首字下沉，引号连同后一个字，末段补终止符', () => {
	expect(decoratePost('<p>台风过境。</p><p>次段。</p>')).toBe(
		`<p><span class="md-dropcap">台</span>风过境。</p><p>次段。${end}</p>`,
	);
	expect(decoratePost('<p>“你好。”</p>')).toContain(
		'<span class="md-dropcap" data-hang="">“你</span>好。”',
	);
});

it.each([
	'<h2 id="a">题</h2><p>台风。</p>',
	'<p>X100 的快门。</p>',
	'<p><a href="/">台</a>风。</p>',
])('不以汉字段落开头时不做首字：%s', (html) => {
	expect(decoratePost(html)).not.toContain('md-dropcap');
});

it('终止符落在注释之前的末段；末块不是段落就不补', () => {
	const notes = '<section class="md-footnotes"><ol><li><p>注。</p></li></ol></section>';
	expect(decoratePost(`<p>末段。</p>${notes}`)).toContain(`${end}</p><section`);
	expect(decoratePost('<p>甲。</p><ul><li>乙</li></ul>')).not.toContain('md-end');
});

it('标题补锚点，注释标题不补；文字即网址的链接加 md-url', () => {
	const html = decoratePost(
		'<h2 id="整段">整段</h2><h5 id="x">小</h5><p><a href="https://example.com/a">https://example.com/a</a> <a class="k" href="https://example.com/b">说明</a></p><section class="md-footnotes"><h2 id="fn-label">注释</h2></section>',
	);
	expect(html).toContain(
		'<h2 id="整段" data-phrases="">整段<a class="md-anchor" href="#整段" aria-label="本节链接" data-pagefind-ignore="">#</a></h2>',
	);
	expect(html).not.toContain('href="#x"');
	expect(html).not.toContain('href="#fn-label"');
	expect(html).toContain('<a href="https://example.com/a" class="md-url">');
	expect(html).toContain('<a class="k" href="https://example.com/b">');
});

it('每个代码块的块头都有复制按钮，没有脚本时隐藏、不进搜索', () => {
	const html = decoratePost(
		'<figure class="md-code"><figcaption class="md-code-head"><span class="md-code-lang">Shell</span></figcaption><pre><code>ls</code></pre></figure>',
	);
	expect(html).toMatch(
		/<button type="button" class="md-copy"[^>]*data-needs-js[^>]*data-pagefind-ignore/u,
	);
	expect(html.match(/data-copy/gu)).toHaveLength(1);
});

it('公式的 MathML 不进搜索索引', () => {
	const html = decoratePost(
		'<p><span class="katex"><span class="katex-mathml"><math></math></span><span class="katex-html">x</span></span></p>',
	);
	expect(html).toContain('<span class="katex-mathml" data-pagefind-ignore="">');
	expect(html).not.toContain('<span class="katex-html" data-pagefind-ignore');
});

it('关于页拆成引文与左题右文的几节，标题前的内容不丢', () => {
	const { lead, sections } = splitAbout(
		'<blockquote class="md-pull"><p>记下来。</p></blockquote>\n<p>开场。</p>\n<h2 id="me">关于<em>我</em></h2>\n<p>甲。</p>\n<p>乙。</p>\n<h2 id="site">博客</h2>',
	);
	expect(lead).toBe('记下来。');
	expect(sections).toEqual([
		{ id: '', title: '', html: '<p>开场。</p>', hyphens: '' },
		{ id: 'me', title: '关于我', html: '<p>甲。</p><p>乙。</p>', hyphens: '' },
		{ id: 'site', title: '博客', html: '', hyphens: '' },
	]);
	expect(splitAbout('')).toEqual({ lead: '', sections: [] });
	const quoted = (text: string) => splitAbout(`<blockquote><p>${text}</p></blockquote>`).lead;
	expect(quoted('“记下来。”')).toBe('记下来。');
	expect(quoted('「记下来。」')).toBe('记下来。');
	expect(quoted('“记”与“忘”')).toBe('“记”与“忘”');
});

it('标题与图注只在词界留折行点，代码与网址不动', () => {
	expect(decoratePost('<h2 id="a">给博客写<code>排版引擎</code>和说明</h2>')).toContain(
		'<h2 id="a" data-phrases="">给<wbr>博客<wbr>写<code>排版引擎</code>和<wbr>说明',
	);
	expect(decoratePost('<figure><figcaption>长沙的傍晚</figcaption></figure>')).toBe(
		'<figure><figcaption data-phrases="">长沙的<wbr>傍晚</figcaption></figure>',
	);
	expect(decoratePost('<p>甲乙丙丁。</p>')).not.toContain('wbr');
});

it('紧凑列表里带子列表的项，自己那一句单独成段', () => {
	expect(decoratePost('<ul><li>外层<ul><li>里层</li></ul></li><li>只有一句</li></ul>')).toBe(
		'<ul><li><p class="md-tight">外层</p><ul><li>里层</li></ul></li><li>只有一句</li></ul>',
	);
	const loose = '<ol><li><p>甲</p><p>乙</p></li></ol>';
	expect(decoratePost(loose)).toBe(loose);
});

it('长西文词的断词点随正文给出，代码、公式与网址不算', () => {
	const { hyphens } = decorate(
		'<p>讲 Typography 与 <code>internationalization</code>，见 <a href="https://example.com/configuration">https://example.com/configuration</a>。</p><pre><code>implementation</code></pre>',
	);
	expect(hyphens).toBe('ty-pog-ra-phy');
});
