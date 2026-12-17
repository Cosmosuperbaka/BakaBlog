import { probeText } from '@bakablog/typeset';
import { expect, it } from 'vitest';
import { searchPlan, subsetPlan, textFor } from './font-plan.ts';
import { withFontPreload } from './preload.ts';

it.each(['data-font="body"', 'class="other prose"'])(
	'正文 %s 两族各档都含全文与自检用字',
	(attr) => {
		const usage = textFor(
			`<h1>标题</h1><div ${attr}><p>正文𠮷<code>ab</code></p></div><blockquote>引</blockquote><script>不算</script>`,
		);
		expect(usage.hasBody).toBe(true);
		expect(usage.serif).toBe(textFor('<p>标题正文𠮷ab引</p>').serif);
		expect(usage.mono).toBe('ab');
		const shared = `正𠮷${probeText[0]}`;
		const plan = subsetPlan(usage, shared);
		const pieces = (id: string) => plan.filter((piece) => piece.id === id);
		for (const id of ['shared', 'page'])
			expect(
				pieces(id)
					.map((piece) => piece.weight)
					.sort(),
			).toEqual([300, 400]);
		for (const piece of pieces('shared')) expect(piece.text).toBe(shared);
		for (const piece of pieces('page')) {
			expect(new Set(piece.text)).toEqual(
				new Set([...(usage.serif + probeText)].filter((c) => !shared.includes(c))),
			);
		}
		expect(pieces('kai').map((piece) => piece.weight)).toEqual([400, 500]);
		for (const piece of pieces('kai'))
			expect(new Set(piece.text)).toEqual(new Set(`正文𠮷ab引${probeText}`));
		expect(pieces('mono').map((piece) => piece.weight)).toEqual([400]);
	},
);

it('没有正文、题字和代码时只出两档宋体', () => {
	const usage = textFor('<div class="ui-prose-note">标题</div>');
	expect(usage.hasBody).toBe(false);
	expect(subsetPlan(usage).map((piece) => piece.family)).toEqual(['Baka Serif', 'Baka Serif']);
});

it('搜索收录正文外的主标题和多段索引正文，跳过导航、忽略区和无索引页', () => {
	const page = textFor(
		'<nav>导航</nav><h1>题<em>目</em></h1><div data-pagefind-body>甲<aside data-pagefind-ignore><b>乙</b></aside></div><p data-pagefind-body>丙<script>丁</script></p>',
	);
	expect(page.indexed).toBe('题目甲丙');
	expect(textFor('<h1>归档</h1>').indexed).toBe('');
	expect(
		textFor('<article data-pagefind-body><h1>标题</h1>题文<a data-footnote-backref>↩</a></article>')
			.indexed,
	).toBe('标题文');
});

it('结果卡片的类型标签也算索引用字', () => {
	expect(
		textFor(
			'<article data-pagefind-body data-pagefind-meta="kind:文章 · 生活"><h1>题</h1></article>',
		).indexed,
	).toBe('文章 ·生活题');
});

it('搜索首屏与两族各档的增量片互斥，楷体另含状态和非索引页题字', () => {
	const search = textFor('<h1>搜索</h1><input type="search" placeholder="比如海">');
	const body = Array.from({ length: 150 }, (_, i) => String.fromCodePoint(0x5000 + i)).join('');
	const pages = [
		search,
		textFor(`<h1>𠮷</h1><div data-pagefind-body>海${body}<code>风</code></div>`),
		textFor('<p data-font="kai">笺</p><h1>鹊</h1>'),
	];
	const plan = searchPlan(search, pages);
	expect(plan.filter((s) => s.id === 'display')).toEqual(
		subsetPlan(search).filter((s) => s.id === 'display'),
	);
	expect(plan.some((s) => s.family === 'Baka Mono')).toBe(false);
	const bases = plan.filter((s) => s.id === 'page' || s.id === 'kai');
	expect(bases).toHaveLength(4);
	for (const first of bases) {
		const pieces = plan.filter(
			(s) => s.family === first.family && !s.as && s.weight === first.weight,
		);
		expect(pieces.length).toBeGreaterThan(2);
		expect(pieces.every((s) => s.ranged)).toBe(true);
		expect(first.text).not.toContain('𠮷');
		const text = pieces.map((s) => s.text).join('');
		expect([...text]).toHaveLength(new Set(text).size);
		for (const c of `𠮷海风${body}${probeText}`) expect(text).toContain(c);
		expect(text).not.toContain('鹊');
		if (first.family === 'Baka Kai') {
			expect(first.text).not.toContain('翻');
			for (const c of '笺正在找…没有找到「」。换个说法，或者去归档里翻翻。处以上先列出前搜索索引没能载入稍后再试0123456789')
				expect(text).toContain(c);
		} else {
			expect(first.text).toContain('比如海');
			expect(text).not.toContain('笺');
		}
	}
	const html = withFontPreload(
		'<script data-early>',
		plan.map((s) => ({ ...s, url: s.id })),
		false,
	);
	expect(html).toContain('"serif400":"page"');
	expect(html).not.toContain('result');
});

it('图表节点和连线标签同时进入宋体、楷体子集，不进搜索摘要', () => {
	const usage = textFor(
		'<main data-pagefind-body>文<figure class="md-mermaid" data-pagefind-ignore><svg><text>潮</text><g class="md-mermaid-label"><text><tspan>涨</tspan></text></g></svg></figure></main>',
	);
	expect(usage.indexed).toBe('文');
	expect(usage.serif).toContain('潮涨');
	expect(usage.kai).toContain('潮涨');
	expect(usage.mono).toBe('');
});

it('标题小片只收标题、站名和首字，正文伪元素也有字形', () => {
	const usage = textFor(
		'<span class="ui-mast__name">庭</span><div class="prose"><h2><a>题</a></h2><span class="md-dropcap">风</span>雨<pre class="md-mermaid-source">A</pre><a data-footnote-backref>↩</a></div>',
	);
	expect(usage.kai).toContain('图表源码');
	expect(usage.serif).toContain('↑');
	const display = subsetPlan(usage).filter((piece) => piece.id === 'display');
	expect(display.map((piece) => piece.weight).sort()).toEqual([300, 400]);
	for (const piece of display)
		expect(piece).toMatchObject({
			family: 'Baka Serif',
			sourceWeight: 300,
			as: 'Baka Serif Display',
			text: '庭题风',
		});
});
