import { probeText } from '@bakablog/typeset';
import { expect, it } from 'vitest';
import { subsetPlan, textFor } from './font-plan.ts';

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

it('标题小片只收标题、站名和首字，正文伪元素也有字形', () => {
	const usage = textFor(
		'<span class="ui-mast__name">庭</span><div class="prose"><h2><a>题</a></h2><span class="md-dropcap">风</span>雨<pre class="md-mermaid-source">A</pre><a data-footnote-backref>↩</a></div>',
	);
	expect(usage.kai).toContain('流程图');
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
