import { toString as plainText } from 'hast-util-to-string';
import { visit } from 'unist-util-visit';
import { describe, expect, it } from 'vitest';
import { checkedRenderer, elements, fragment, only } from './test-tree.ts';

const { render } = checkedRenderer();
const corpus = [
	[
		'标签和属性',
		'<script>审稿标记</script>\n\n<kbd id="fake" name="fake" class="fake" style="color:red" onclick="fixture">键</kbd><img src=x onerror=fixture><input type=text><svg><title>图</title></svg><math>式</math>\n\n<!-- 注释保密 -->',
	],
	[
		'白名单属性',
		'<details open ontoggle="fixture" id="fake"><summary style="color:red">点开</summary><abbr title="缩写" onpointerover="fixture">词</abbr><sub name="fake">下</sub><sup class="fake">上</sup><mark data-slot="0">亮</mark><ins id="fake">增</ins><del style="color:red">删</del><br onclick="fixture"></details>',
	],
	[
		'其他活动元素',
		'<style>规则</style><iframe>页</iframe><object>物</object><embed><form>表</form><link><meta><base>',
	],
	[
		'行内与实体协议',
		'[甲](JaVaScRiPt:fixture) [乙](&#x6a;avascript&colon;fixture) [丙](vbscript:fixture) [丁](data:text/plain,fixture) [空](<&#9;javascript:fixture>)',
	],
	[
		'定义及自动链接',
		'[引][def] ![图][pic] <javascript:fixture> <vbscript:fixture> <data:text/plain,fixture>\n\n[def]: JaVaScRiPt:fixture\n[pic]: data:image/png,fixture',
	],
	[
		'图片协议及属性边界',
		'![坏图](javascript:fixture) ![图 \u0022 onload=\u0022fixture <kbd>](/pic.jpg \u0027\u0022 onerror=\u0022fixture <img>\u0027) [字](/ok \u0027\u0022 onclick=\u0022fixture <script>\u0027)',
	],
	[
		'指令',
		'::youtube{id="x\\" onload=fixture"}\n\n::bilibili{id=BV1xx411c7mD onclick=fixture}\n\n:bad[<script>字</script>]{onclick=fixture}',
	],
	[
		'行内标记',
		'||<kbd onmouseover=fixture>剧透</kbd><svg>图</svg>|| {<script>字</script>|<abbr title="音" onclick=fixture>音</abbr>}',
	],
	['提示块', '> [!TIP] <img onerror=fixture> <kbd onclick=fixture>键</kbd>\n> 正文'],
	[
		'代码围栏',
		'~~~js title="x\\" onload=\\"fixture <img>" {1}\nconst text = "<script>";\n~~~\n\n~~~mermaid\n<img onerror=fixture>\n~~~',
	],
	[
		'公式',
		'$\\href{javascript:fixture}{文字}$ $\\htmlClass{fake}{x}$ $\\htmlStyle{color:red}{x}$ $\\includegraphics{https://example.com/a.png}$',
	],
	[
		'伪造渲染结果',
		'<span class="md-spoiler" data-slot="0">文字</span><a id="fn-1" href="/x">卡</a><div class="md-code">码</div>',
	],
	['派生图地址', '![图](/media/id/photo.jpg)'],
] as const;

const classes: Record<string, string[]> = {
	p: ['md-callout-title'],
	details: ['md-details'],
	div: ['md-details-body', 'md-callout-body'],
	img: ['md-inline-image'],
	aside: ['md-callout'],
	figure: ['md-figure', 'md-mermaid', 'md-code'],
	pre: ['md-mermaid-source', 'shiki'],
	figcaption: ['md-code-head'],
	span: [
		'md-spoiler',
		'line',
		'md-code-lang',
		'md-code-title',
		'md-math-inline',
		'katex',
		'katex-html',
		'katex-base',
		'mord,text',
		'mord',
		'katex-strut',
		'katex-mathml',
	],
};

const attributes: Record<string, string[]> = {
	p: ['className'],
	kbd: [],
	details: ['className', 'open'],
	summary: [],
	div: ['className'],
	abbr: ['title'],
	sub: [],
	sup: [],
	mark: [],
	ins: [],
	del: [],
	br: [],
	a: ['href', 'title', 'rel', 'target', 'dataExternal'],
	img: ['src', 'srcSet', 'alt', 'className', 'loading', 'decoding'],
	ruby: [],
	rt: [],
	rp: [],
	figure: ['className', 'dataLang', 'dataTitle', 'dataLines', 'dataSize'],
	figcaption: ['className'],
	aside: ['className', 'dataKind'],
	span: ['className', 'tabIndex', 'style', 'dataHighlight', 'dataError', 'ariaHidden'],
	pre: ['className', 'tabIndex', 'style'],
	code: [],
	strong: [],
	math: ['xmlns'],
	semantics: [],
	mrow: [],
	mtext: [],
	mstyle: ['mathcolor'],
	mi: [],
	annotation: ['encoding'],
	mo: [],
};
describe('正文进入预览 DOM 前的边界', () => {
	it.each(corpus)('%s', async (_, source) => {
		const result = await render(source, {
			resolveImage: () => ({
				src: '/cover.png',
				sources: [
					{ src: '/small.png', width: 320 },
					{ src: 'ftp://example.com/x', width: 640 },
				],
			}),
		});
		const tree = fragment(result.html);
		expect(result.html).toMatchSnapshot();
		visit(tree, (node) => {
			expect(['root', 'element', 'text']).toContain(node.type);
		});
		for (const el of elements(tree)) {
			expect(Object.hasOwn(attributes, el.tagName), el.tagName).toBe(true);
			for (const [key, value] of Object.entries(el.properties)) {
				expect(attributes[el.tagName], el.tagName).toContain(key);
				if (key === 'className') expect(classes[el.tagName]).toContain(String(value));
				if (key === 'style') {
					const shiki = /^(?:--shiki-(?:light|dark)(?:-bg)?:#[\da-f]{6,8};?)+$/i;
					if (el.tagName === 'pre' || String(value).startsWith('--shiki'))
						expect(String(value)).toMatch(shiki);
					else expect(['color:#cc0000;', 'height:1em;vertical-align:-0.25em;']).toContain(value);
				}
				if (key === 'href') {
					const url = new URL(String(value), 'https://example.com/');
					expect(['http:', 'https:', 'mailto:']).toContain(url.protocol);
				}
				if (key === 'src')
					expect(['https:', 'http:']).toContain(
						new URL(String(value), 'https://example.com/').protocol,
					);
				if (key === 'srcSet')
					for (const candidate of String(value).split(', ')) {
						const parts = /^(\S+) ([1-9]\d*)w$/.exec(candidate);
						expect(parts).not.toBeNull();
						expect(['https:', 'http:']).toContain(
							new URL(String(parts?.[1]), 'https://example.com/').protocol,
						);
					}
			}
		}
		expect(plainText(tree)).not.toContain('注释保密');
		if (source === corpus[10][1])
			expect(elements(tree, 'a').length + elements(tree, 'img').length).toBe(0);
	});
	it('保留被拒标签的字面值、合法属性和安全的引用式链接', async () => {
		const tree = fragment(
			(
				await render(
					'<kbd title="多余">键</kbd> <abbr title="字面 &quot; 引号">词</abbr> <bad title=">">错</bad><!--无-->\n\n[图][id]\n\n[id]: https://example.com/ok',
				)
			).html,
		);
		expect(only(tree, 'kbd').properties).toEqual({});
		expect(only(tree, 'abbr').properties).toEqual({ title: '字面 " 引号' });
		expect(plainText(tree)).toContain('<bad title=">">错</bad>');
		expect(only(tree, 'a').properties.href).toBe('https://example.com/ok');
	});
});
