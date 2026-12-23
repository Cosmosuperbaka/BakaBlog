import { toString as plainText } from 'hast-util-to-string';
import katex from 'katex';
import { expect, it } from 'vitest';
import { excerpt, type ResolvedImage } from './index.ts';
import { checkedRenderer, elements, fragment, only, required, shape } from './test-tree.ts';

const { render } = checkedRenderer();
const external = 'target="_blank" rel="noopener noreferrer" data-external=""';
const literal = (s: string) => `<span class="md-literal" style="white-space: pre-wrap">${s}</span>`;
const math = (value: string) =>
	`<div class="md-math">${katex.renderToString(value, { displayMode: true })}</div>`;
const img = (alt: string, src: string, attrs = '') =>
	`<img alt="${alt}" src="${src}" loading="lazy" decoding="async" ${attrs}>`;
const figure = (body: string, attrs = '') => `<figure class="md-figure" ${attrs}>${body}</figure>`;
function same(html: string, expected: string) {
	expect(shape(fragment(html))).toEqual(shape(fragment(expected)));
}

it.each([
	[
		'||https://example.com/x||',
		`<p><span class="md-spoiler" tabindex="0"><a href="https://example.com/x" ${external}>https://example.com/x</a></span></p>`,
	],
	[
		'||<details>秘密</details>||',
		'<p><span class="md-spoiler" tabindex="0">&lt;details>秘密&lt;/details></span></p>',
	],
	['甲 *<summary>字</summary>*', '<p>甲 <em>&lt;summary>字&lt;/summary></em></p>'],
	['||未闭', '<p>||未闭</p>'],
	[
		'||https://example.com/a%7C%7Cb||**公开**',
		`<p><span class="md-spoiler" tabindex="0"><a href="https://example.com/a%7C%7Cb" ${external}>https://example.com/a%7C%7Cb</a></span><strong>公开</strong></p>`,
	],
	[
		'详见 https://example.com/x。**后面**的字',
		`<p>详见 <a href="https://example.com/x" ${external}>https://example.com/x</a>。<strong>后面</strong>的字</p>`,
	],
	[
		'**https://example.com/x**后面',
		`<p><strong><a href="https://example.com/x" ${external}>https://example.com/x</a></strong>后面</p>`,
	],
	[
		'>www.example.com，[注 https://example.com/x，见下]',
		`<blockquote class="md-pull"><p><a href="http://www.example.com" ${external}>www.example.com</a>，[注 <a href="https://example.com/x" ${external}>https://example.com/x</a>，见下]</p></blockquote>`,
	],
	['以 https://开头', '<p>以 https://开头</p>'],
	['[https://example.com/x，见](/read)', '<p><a href="/read">https://example.com/x，见</a></p>'],
	[
		'||[https://example.com/x](/read)||',
		'<p><span class="md-spoiler" tabindex="0"><a href="/read">https://example.com/x</a></span></p>',
	],
	['[<https://example.com>](/read)', '<p><a href="/read">https://example.com</a></p>'],
	['[<a href="/内">字</a>](/read)', '<p><a href="/read">&lt;a href="/内">字&lt;/a></a></p>'],
	[
		'- :::other\n  甲\n  乙\n  :::',
		`<ul>\n<li>${literal(':::other\n  甲\n  乙\n  :::')}</li>\n</ul>`,
	],
	[
		'> :::other\n>  甲\n> :::',
		`<blockquote class="md-pull"><p>${literal(':::other\n&gt;  甲\n&gt; :::')}</p></blockquote>`,
	],
	// 冒号后面紧跟着字再接方括号，是平常的句子，不是指令。
	[
		'参考:文档[这里](/read)，10:30 出发，key:value[**粗**]{x}',
		'<p>参考:文档<a href="/read">这里</a>，10:30 出发，key:value[<strong>粗</strong>]{x}</p>',
	],
	['前\n$$x$$\n后', `<p>前</p>\n${math('x')}\n<p>后</p>`],
	['前  \n$$x$$  \n后', `<p>前</p>\n${math('x')}\n<p>后</p>`],
	['$$x$$\n$$y$$', `${math('x')}\n${math('y')}`],
	[
		'$\\rule{2em}{1em}$',
		`<p><span class="md-math-inline">${katex.renderToString('\\rule{2em}{1em}')}</span></p>`,
	],
	['## !!!\n\n## ???', '<h2 id="section">!!!</h2>\n<h2 id="section-1">???</h2>'],
	['> ——开场\n> 正文', '<blockquote class="md-pull"><p>——开场正文</p></blockquote>'],
	['> \\[!NOTE]\n> 文', '<blockquote class="md-pull"><p>[!NOTE] 文</p></blockquote>'],
	['甲\n<kbd></kbd>乙', '<p>甲<kbd></kbd>乙</p>'],
	['甲<kbd>\uFE00</kbd>\n乙', '<p>甲<kbd>\uFE00</kbd>乙</p>'],
	['甲\uFE00\n乙', '<p>甲\uFE00乙</p>'],
	['甲\nＡ', '<p>甲 Ａ</p>'],
	['甲\n１', '<p>甲 １</p>'],
	...['・', '·', '‧'].map((dot): [string, string] => [`甲\n${dot}\n乙`, `<p>甲${dot}乙</p>`]),
	['甲\n`乙`', '<p>甲<code>乙</code></p>'],
	[
		':::poem\n<kbd>甲\n乙</kbd>\n:::',
		'<div class="md-poem"><p><span class="md-line"><kbd>甲</kbd></span><span class="md-line"><kbd>乙</kbd></span></p></div>',
	],
	['::youtube{id=AAAAAAAAAAA id=dQw4w9WgXcQ}', '<p>::youtube{id=AAAAAAAAAAA id=dQw4w9WgXcQ}</p>'],
	[
		':::details[]\n字\n:::',
		'<details class="md-details"><summary>展开</summary><div class="md-details-body"><p>字</p></div></details>',
	],
	[
		'![甲](/a)\n![乙](/b)',
		`<div class="md-gallery" data-count="2">${figure(img('甲', '/a'))}${figure(img('乙', '/b'))}</div>`,
	],
	['[章节](https:notes) [乙](http:/x)', '<p>章节 乙</p>'],
	[
		'|甲|乙|\n|--|--|\n|春|',
		'<div class="md-table" role="region" aria-label="表格" tabindex="0"><table>\n<thead>\n<tr>\n<th>甲</th>\n<th>乙</th>\n</tr>\n</thead>\n<tbody>\n<tr>\n<td>春</td>\n<td></td>\n</tr>\n</tbody>\n</table></div>',
	],
])('复核 %s', async (md, html) => same((await render(md)).html, html));

it('出处保留自己的行号', async () => {
	same(
		(await checkedRenderer({ sourceLines: true }).render('> 文\n> ——出处')).html,
		'<figure class="md-quote" data-line="1"><blockquote class="md-pull" data-line="1"><p data-line="1">文</p></blockquote><figcaption data-line="2">出处</figcaption></figure>',
	);
});

it('单行公式之后的段落从下一行开始', async () => {
	const html = (await checkedRenderer({ sourceLines: true }).render('前\n$$x$$\n后')).html;
	same(
		html,
		`<p data-line="1">前</p>\n${math('x').replace('class="md-math"', 'class="md-math" data-line="2"')}\n<p data-line="3">后</p>`,
	);
});

it('保留标题前缀与脚注的完整结构，原始 HTML 在场时也移出脚注上标', async () => {
	const source = '[章节[^1]](/read)\n\n[^1]: 注';
	const expected =
		'<p><a href="/read">章节</a><sup><a href="#fn-1" id="fnref-1" data-footnote-ref aria-describedby="fn-label">1</a></sup></p>\n<section data-footnotes class="md-footnotes"><h2 id="fn-label">注释</h2>\n<ol>\n<li id="fn-1"> <p>注 <a href="#fnref-1" data-footnote-backref aria-label="返回第 1 条注释的引用">↑</a></p> </li>\n</ol>\n</section>';
	same((await render(source)).html, expected);
	same(
		(await render(source.replace('章节', '<kbd>节</kbd>'))).html,
		expected.replace('章节', '<kbd>节</kbd>'),
	);
	for (const [label, id] of [
		['main', 'main'],
		['series-heading', 'series-heading'],
		['app', 'app'],
		['ui-main', 'section-ui-main'],
		['fn-a', 'section-fn-a'],
		['fnref-a', 'section-fnref-a'],
		['!!!', 'section'],
	]) {
		same((await render(`## ${label}`)).html, `<h2 id="${id}">${label}</h2>`);
	}
});

it('视频固定外链，中文域名与 ASCII 表示同站', async () => {
	for (const siteHost of [undefined, 'www.bilibili.com']) {
		same(
			(await render('::bilibili{id=BV1xx411c7mD}', siteHost ? { siteHost } : {})).html,
			`<figure class="md-video" data-provider="bilibili" data-id="BV1xx411c7mD"><a href="https://www.bilibili.com/video/BV1xx411c7mD/" ${external}>在哔哩哔哩观看</a></figure>`,
		);
	}
	for (const siteHost of ['例子.example', 'xn--fsqu00a.example']) {
		for (const domain of ['例子.example', 'xn--fsqu00a.example']) {
			const href = `https://${domain}/`;
			same(
				(await render(`[章](${href})`, { siteHost })).html,
				`<p><a href="${encodeURI(href)}">章</a></p>`,
			);
		}
	}
});

it('代码标题中的转义引号与实体', async () => {
	for (const quote of ['\\"', '&quot;']) {
		const tree = fragment((await render(`~~~ts title="a${quote}b"\nx\n~~~`)).html);
		expect(only(tree, 'figure').properties.dataTitle).toBe('a"b');
		expect(
			elements(tree, 'span')
				.filter((el) => String(el.properties.className) === 'md-code-title')
				.map(plainText),
		).toEqual(['a"b']);
	}
});

it.each([
	['||https://example.com/x||', 100, ''],
	['||<details>秘密</details>||', 100, ''],
	['||未闭', 100, '||未闭'],
	['::youtube{id=bad}', 100, ''],
	[':::other[标题]\n正文\n:::', 100, '正文'],
	['e\u0301fg', 2, 'é…'],
	['.\u0301甲乙丙', 3, '.\u0301甲…'],
	['👨‍👩‍👧‍👦甲乙丙', 3, '👨‍👩‍👧‍👦甲…'],
	['👨‍👩‍👧‍👦abc', 3, '👨‍👩‍👧‍👦…'],
	['A\n\n·\n\nB', 100, 'A · B'],
	['甲\uFE00\n\nB', 100, '甲\uFE00 B'],
	['A\n\n文\n\n，\n\nB\n\nC', 100, 'A 文，B C'],
	['甲。\n\n乙\n\n> 丙！\n\nD', 100, '甲。乙 丙！D'],
	['他说“好”\n\n走了', 100, '他说“好”走了'],
	['- 苹果\n- 梨（黄）\n- 桃。\n- Fig\n\n正文', 100, '苹果、梨（黄）、桃。Fig 正文'],
	['- 甲\n\n  乙\n- 丙\n  1. 丁\n  2. 戊\n- 己', 100, '甲 乙、丙 丁、戊 己'],
	['- Fig\n- Pear!\n- Plum\n\n“Yes”\n\nNo', 100, 'Fig, Pear! Plum “Yes” No'],
	[':::poem\n床前明月光\n疑是地上霜\n:::', 100, '床前明月光 疑是地上霜'],
	['甲……乙丙', 4, '甲……'],
	['甲乙丙，丁', 5, '甲乙丙，丁'],
	['第一句说完了。第二句还没有说完', 12, '第一句说完了。'],
	['他说：“好。”又说了很多很多', 10, '他说：“好。”'],
	['短。这一句很长，逗号后面还有很多字', 14, '短。这一句很长…'],
	['圆周率约等于 3.14159，后面还有', 11, '圆周率约等于…'],
	['Version 3.1 is out, and more', 13, 'Version 3.1…'],
	['Pneumonoultramicroscopic', 6, 'Pneum…'],
] as const)('摘要 %s', (md, max, want) => expect(excerpt(md, max)).toBe(want));

it('派生图校验每个地址、描述符、占位与尺寸', async () => {
	const source = '![图](/media/id/photo.jpg)';
	async function check(input: ResolvedImage, attrs = '', src = '/cover.png') {
		same(
			(await render(source, { resolveImage: () => input })).html,
			figure(img('图', src, attrs), 'data-size="normal"'),
		);
	}
	await check(
		{
			src: '/cover.png',
			sources: [{ src: 'ftp://example.com/cover.png', width: 320 }],
			sizes: '80vw',
			placeholder: '#ddd',
		},
		'style="--placeholder: #ddd"',
	);
	await check(
		{
			src: 'ftp://example.com/p',
			full: 'mailto:x@example.com',
			width: -1,
			height: Infinity,
			placeholder: 'inherit',
			sizes: '80vw',
		},
		'',
		'/media/id/photo.jpg',
	);
	const sources = [
		{ src: '/a', width: 32 },
		{ src: '/b, /c', width: 4 },
		{ src: '/d', width: 1.5 },
		{ src: '/e', width: 0 },
	];
	const srcset = 'srcset="/a 32w"';
	for (const color of ['#123', '#abcd', '#abcdef', '#12345678'])
		await check(
			{ src: '/cover.png', sources, placeholder: color },
			`${srcset} style="--placeholder: ${color}"`,
		);
	for (const format of ['webp', 'png', 'jpeg', 'avif']) {
		const data = `data:image/${format};base64,AA==`;
		await check(
			{ src: '/cover.png', placeholder: data },
			`style="--placeholder: url(&quot;${data}&quot;)"`,
		);
	}
	const prefix = 'data:image/png;base64,';
	const data = prefix + 'A'.repeat(Math.floor((4096 - prefix.length) / 4) * 4);
	await check(
		{ src: '/cover.png', placeholder: data },
		`style="--placeholder: url(&quot;${data}&quot;)"`,
	);
	for (const placeholder of [
		`${data}AAAA`,
		...['A', 'AA=A', 'A==='].map((s) => prefix + s),
		'#12',
		'url(x)',
		'data:image/svg+xml;base64,AA==',
		`${prefix}?`,
	])
		await check({ src: '/cover.png', placeholder });
	const sizes = `${' '.repeat(196)}80vw`;
	await check({ src: '/cover.png', sources, sizes }, `${srcset} sizes="${sizes}"`);
	for (const invalid of [`${sizes} `, 'calc(20vw);'])
		await check({ src: '/cover.png', sources, sizes: invalid }, srcset);
	const result = await render(`${source}\n${source}`, {
		resolveImage: () => ({ src: '/a', width: Number.MAX_VALUE, height: Number.MIN_VALUE }),
	});
	const item = figure(img('图', '/a', `width="${Number.MAX_VALUE}" height="${Number.MIN_VALUE}"`));
	same(result.html, `<div class="md-gallery" data-count="2">${item}${item}</div>`);
});

it.each(['details', 'summary'])('软换行后的 %s 在遮罩内按字面显示', async (tag) => {
	const md = `||甲\n<${tag}>秘密</${tag}>||`;
	const result = await render(md);
	same(
		result.html,
		`<p><span class="md-spoiler" tabindex="0">甲 &lt;${tag}>秘密&lt;/${tag}></span></p>`,
	);
	expect(result.features.spoiler).toBe(true);
	expect(excerpt(md, 100)).toBe('');
});
it('重复标题避开脚注和已有标题', async () => {
	const result = await render('## section-fn-1\n\n## fn\n\n## fn\n\n参考[^a]\n\n[^a]: 注');
	expect(result.headings.map((h) => h.id)).toEqual(['section-fn-1', 'fn', 'section-fn-1-1']);
});
it('字符实体换行两侧的公式留在原段落', async () => {
	for (const md of ['前&#10;$$x$$&#10;后', '前\n$$x$$&#10;后', '前&#10;$$x$$\n后']) {
		const tree = fragment((await render(md)).html);
		expect(tree.children).toHaveLength(1);
		expect(
			elements(only(tree, 'p'), 'span').some(
				(el) => String(el.properties.className) === 'md-math-inline',
			),
		).toBe(true);
	}
});
it.each(['', '<kbd></kbd>'])('唯一的脚注移出后移除空链接，保留有图片的链接 %s', async (empty) => {
	const md = `[*[^a]*](/p) [${empty} [^a]](/empty) [![图](/a)[^a]](/q)\n\n[^a]: 注`;
	const p = elements(fragment((await render(md)).html), 'p')[0];
	const links = elements(required(p), 'a');
	expect(links.map((el) => el.properties.href)).toEqual(['#fn-1', '#fn-1', '/q', '#fn-1']);
	expect(elements(required(p), 'em')).toHaveLength(0);
});

it('折叠块可跟在空行后，也可从引用或列表开头开始', async () => {
	const block = '<details open><summary>标题</summary>内容</details>';
	for (const prefix of ['段落\n\n', '> ', '- ']) {
		const tree = fragment((await render(prefix + block)).html);
		expect(plainText(only(only(tree, 'details'), 'summary'))).toBe('标题');
	}
});
