import { toString as plainText } from 'hast-util-to-string';
import { describe, expect, it, vi } from 'vitest';
import { languages } from '../languages.ts';
import { createRenderer, excerpt } from './index.ts';
import { checkedRenderer, elements, fragment, only, required } from './test-tree.ts';

const { render } = checkedRenderer();
const document = async (md: string) => fragment((await render(md)).html);
const files = (
	import.meta as ImportMeta & { glob(pattern: string, options: unknown): Record<string, string> }
).glob('./**/*.{ts,md}', { eager: true, query: '?raw', import: 'default' });
const post = {
	title: '来自河港',
	summary: '下一班船',
	category: '生活',
	publishedAt: '2026-11-02T08:00:00.000Z',
	dateText: '2026-11-02',
};

describe('共享正文', () => {
	it('从包入口渲染完整样张，报告所有特性', async () => {
		const module = await import('@bakablog/markdown/render');
		expect(module.createRenderer).toBe(createRenderer);
		const result = await render(files['./fixtures/showcase.md'] as string, {
			posts: new Map([['harbor-notes', post]]),
		});
		expect(result.features).toEqual({
			code: true,
			math: true,
			mermaid: true,
			video: true,
			spoiler: true,
			footnotes: true,
			gallery: true,
			table: true,
		});
		expect(result.headings.map((h) => h.text)).toEqual(['雨停以后', '记录潮位', '留给下一班船']);
		expect(result.html).toContain('class="md-postcard"');
		expect(result.html).not.toContain('data-slot');
	});
	it('给目录分配唯一锚点，并保留中文强调、删除线与硬换行', async () => {
		const result = await render(
			'## 海 **注意：**后面\n\n## 海 注意：后面\n\n#### 更深\n\n##### 略\n\n甲\n**乙**\n。下一行\nEnglish\n한국\nかな  \n硬\\\n换。~~取消：~~后面、*小心：*前方',
		);
		expect(result.headings).toEqual([
			{ depth: 2, id: '海-注意后面', text: '海 注意：后面' },
			{ depth: 2, id: '海-注意后面-1', text: '海 注意：后面' },
			{ depth: 4, id: '更深', text: '更深' },
		]);
		expect(result.html).toContain('甲<strong>乙</strong>。下一行 English 한국かな<br>');
		expect(result.html).toMatch(/硬<br>\s*换。<del>取消：<\/del>后面、<em>小心：<\/em>前方/);
	});
	it('单个波浪号表示范围，不是删除线', async () => {
		const source = '10~20 度，30~40 度；H~2~O';
		expect((await render(`${source}；~~旧~~新`)).html).toBe(`<p>${source}；<del>旧</del>新</p>`);
	});
	it('标记跨越强调和链接，代码、转义、实体和不匹配的定界符保留', async () => {
		const tree = await document(
			'||**遮住** 和 [书](/a)|| ==*突出*== {**漢字**|[かんじ](/b)}，\u0060||码||\u0060 $x||y$；a || b || c，a == b == c，\\|\\|普通\\|\\|，&#61;&#61;原文==，{ 缺|音}，||未闭',
		);
		const spoiler = elements(tree, 'span').filter(
			(n) => n.properties.className?.toString() === 'md-spoiler',
		);
		expect(spoiler).toHaveLength(1);
		expect(spoiler[0]?.properties.tabIndex).toBe(0);
		expect(plainText(only(spoiler[0], 'strong'))).toBe('遮住');
		expect(plainText(only(only(tree, 'mark'), 'em'))).toBe('突出');
		const ruby = only(tree, 'ruby');
		expect(ruby.children.map((n) => (n.type === 'element' ? n.tagName : n.type))).toEqual([
			'strong',
			'rp',
			'rt',
			'rp',
		]);
		expect(plainText(only(only(ruby, 'rt'), 'a'))).toBe('かんじ');
		expect(plainText(only(tree, 'code'))).toBe('||码||');
		expect(plainText(tree)).toContain(
			'a || b || c，a == b == c，||普通||，==原文==，{ 缺|音}，||未闭',
		);
	});
	it('只装饰站外 HTTP 链接，从上下文生成文章卡片', async () => {
		const md =
			'[外](HTTPS://else.example.com/x) [本站](https://EXAMPLE.com/x) [路](/x) [锚](#id) [信](mailto:x@example.com)\n\n[旧标题](/posts/one/)\n\n[未收录](/posts/two/)';
		const tree = fragment(
			(await render(md, { siteHost: 'example.com', posts: new Map([['one', post]]) })).html,
		);
		const links = elements(tree, 'a');
		expect(links[0]?.properties).toMatchObject({
			target: '_blank',
			rel: ['noopener', 'noreferrer'],
			dataExternal: '',
		});
		for (const link of links.slice(1)) expect(link.properties.target).toBeUndefined();
		const card = required(links[5]);
		expect(card.properties).toEqual({
			className: ['md-postcard'],
			href: '/posts/one/',
		});
		expect(
			card.children.map(
				(n) => n.type === 'element' && [n.tagName, n.properties.className, plainText(n)],
			),
		).toEqual([
			['span', ['md-postcard-title'], post.title],
			['span', ['md-postcard-summary'], post.summary],
			['span', ['md-postcard-meta'], `${post.dateText} · ${post.category}`],
		]);
		expect(only(tree, 'time').properties.dateTime).toBe(post.publishedAt);
		expect(elements(tree, 'p')).toHaveLength(2);
		expect((await render('[本站](https://example.com)')).html).toContain('data-external');
	});
	it('单图、带链接的图、图组、行内图和派生图共用媒体尺寸', async () => {
		const src = '/media/demo-a/河.jpg';
		const resolveImage = vi.fn(() => ({
			src: '/derived.jpg',
			sources: [
				{ src: '/small.jpg', width: 320 },
				{ src: '/derived.jpg', width: 640 },
			],
			sizes: '75vw',
			full: '/full.jpg',
			placeholder: '#ddd',
		}));
		const tree = fragment(
			(
				await render(
					'[![河](' +
						src +
						'?v=2#wide "图注")](/large)\n\n![一](' +
						src +
						'#full)\n![二](/remote.jpg)\n\n行内![三](' +
						src +
						' "只作图注")文字',
					{ media: new Map([[src, { width: 600, height: 400 }]]), resolveImage },
				)
			).html,
		);
		expect(resolveImage).toHaveBeenCalledTimes(3);
		expect(resolveImage).toHaveBeenCalledWith(src, { width: 600, height: 400 });
		const [standalone, group1, group2] = elements(tree, 'figure');
		expect(standalone?.properties).toEqual({ className: ['md-figure'], dataSize: 'wide' });
		expect(only(standalone, 'a').properties.href).toBe('/large');
		expect(plainText(only(tree, 'figcaption'))).toBe('图注');
		expect(only(standalone, 'img').properties).toEqual({
			src: '/derived.jpg',
			srcSet: '/small.jpg 320w, /derived.jpg 640w',
			sizes: '75vw',
			width: 600,
			height: 400,
			dataFull: '/full.jpg',
			style: '--placeholder: #ddd',
			alt: '河',
			loading: 'lazy',
			decoding: 'async',
		});
		expect(only(tree, 'div').properties).toEqual({ className: ['md-gallery'], dataCount: '2' });
		expect(group1?.properties).toMatchObject({ dataSize: 'full', style: '--ratio: 1.5' });
		expect(group2?.properties.style).toBeUndefined();
		expect(only(only(tree, 'p'), 'img').properties.className).toEqual(['md-inline-image']);
		const normal = await document('![外](https://example.com/p.jpg#full)');
		expect(only(normal, 'img').properties.src).toBe('https://example.com/p.jpg');
	});
	it('代码标题、强调范围、双主题、别名、差异、纯文本和流程图', async () => {
		const tree = await document(
			[
				'~~~ts title="src/x.ts" {2,4-6}',
				'const a = 1;',
				'b',
				'c',
				'd',
				'e',
				'f',
				'~~~',
				'',
				'~~~diff',
				'@@ 上下文',
				'+增加',
				'-删去',
				' 原文',
				'~~~',
				'',
				'~~~constructor',
				'<raw>&',
				'~~~',
				'',
				'~~~',
				'plain',
				'~~~',
				'',
				'~~~mermaid',
				'graph LR; A-->B',
				'~~~',
			].join('\n'),
		);
		const [code, diff, unknown, plain, diagram] = elements(tree, 'figure');
		expect(code?.properties).toEqual({
			className: ['md-code'],
			dataLang: 'ts',
			dataTitle: 'src/x.ts',
		});
		expect(elements(only(code, 'figcaption'), 'span').map(plainText)).toEqual([
			'TypeScript',
			'src/x.ts',
		]);
		const pre = only(code, 'pre');
		expect(pre.properties).toMatchObject({ className: ['shiki'], tabIndex: 0 });
		const lines = only(code, 'code').children.filter((n) => n.type === 'element');
		expect(lines.map((n) => n.properties.dataHighlight !== undefined)).toEqual([
			false,
			true,
			false,
			true,
			true,
			true,
		]);
		expect(
			elements(pre, 'span').some((n) => String(n.properties.style).includes('--shiki-dark:')),
		).toBe(true);
		expect(
			only(diff, 'code')
				.children.filter((n) => n.type === 'element')
				.map((n) => n.properties.dataDiff),
		).toEqual(['hunk', 'add', 'remove', undefined]);
		for (const [block, name] of [
			[required(unknown), 'constructor'],
			[required(plain), '文本'],
		] as const)
			expect(plainText(only(block, 'figcaption'))).toBe(name);
		expect(plainText(only(unknown, 'code'))).toBe('<raw>&');
		expect(elements(tree, 'button')).toHaveLength(0);
		expect(only(diagram, 'svg').properties.ariaLabel).toBe('流程图');
		expect(plainText(required(diagram))).toBe('AB');
	});
	it('要强调的行可以有空格、重叠、超出末行，写反的不算', async () => {
		const emphasized = async (lines: string) => {
			const tree = await document(`~~~{${lines}}\n1\n2\n3\n4\n~~~`);
			return only(tree, 'code')
				.children.filter((n) => n.type === 'element')
				.flatMap((n) => (n.properties.dataHighlight === undefined ? [] : plainText(n)));
		};
		expect(await emphasized('2 - 3')).toEqual(['2', '3']);
		expect(await emphasized('1-2, 2-3')).toEqual(['1', '2', '3']);
		expect(await emphasized('0-1,4-99')).toEqual(['1', '4']);
		expect(await emphasized('4-1,9')).toEqual([]);
	});
	it('列出的语言都有语法，按显示的名字排在块头', async () => {
		const drawn = languages.filter(([language]) => language !== 'mermaid');
		const tree = await document(drawn.map(([language]) => `~~~${language}\n1\n~~~`).join('\n\n'));
		const figures = elements(tree, 'figure');
		expect(figures.map((figure) => plainText(only(figure, 'figcaption')))).toEqual(
			drawn.map(([, name]) => name),
		);
		// 上过色的 pre 带着两套颜色。
		expect(figures.filter((figure) => !only(figure, 'pre').properties.style)).toEqual([]);
	});
	it('公式分行、错误恢复和排版钩子看到的最终结构', async () => {
		let calls = 0;
		const renderer = createRenderer({
			sourceLines: true,
			async transform(tree) {
				await Promise.resolve();
				calls++;
				for (const span of elements(tree, 'span'))
					if (span.properties.className?.toString() === 'md-math-inline') span.children = [];
				tree.children.push({ type: 'text', value: '<最后一步>' });
			},
		});
		const md = '甲 $x$。\n\n$$\na^2\n$$\n\n$$b^2$$\n\n$\\unknownCommand$';
		const tree = fragment((await renderer.render(md)).html);
		expect(elements(tree, 'math')).toHaveLength(2);
		expect(elements(tree, 'div').map((n) => n.properties.dataLine)).toEqual(['3', '7']);
		expect(plainText(tree)).toContain('<最后一步>');
		expect(calls).toBe(1);
		const bad = only(await document('$\\unknownCommand$'), 'span');
		expect(bad.properties.dataError).toBe('');
		expect(plainText(bad)).toBe('\\unknownCommand');
	});
	it('提示标题、引用出处、折叠与逐行诗节', async () => {
		const md =
			'> [!tiP] **小记**\n> 甲  \n> 乙\n\n> 平凡\n\n> 甲\n> —— *晚报* [链接](/a)\n\n> 乙\n>\n> —— 末段\n\n:::details[**标题**]\n内文\n:::\n\n<details open><summary>旧标题</summary>旧内容</details>\n\n:::details\n内文\n:::\n\n:::poem\n甲 **跨\n行**  \n丙\n\n末节\n:::';
		const tree = await document(md);
		const aside = only(tree, 'aside');
		expect(aside.properties).toMatchObject({ className: ['md-callout'], dataKind: 'tip' });
		expect(plainText(only(aside, 'strong'))).toBe('小记');
		expect(only(aside, 'div').properties.className).toEqual(['md-callout-body']);
		expect(elements(aside, 'br')).toHaveLength(1);
		expect(elements(tree, 'blockquote').map(plainText)).toEqual(['平凡', '甲', '乙']);
		const pulled = async (md: string) =>
			only(await document(md), 'blockquote').properties.className?.toString();
		expect(await pulled('> 一句话')).toBe('md-pull');
		expect(await pulled(`> ${'长'.repeat(61)}`)).toBeUndefined();
		expect(await pulled('> 一段\n>\n> 两段')).toBeUndefined();
		expect(await pulled('> - 列表')).toBeUndefined();
		const multi = await document('> 引文\n>\n> —— *作者*，\n> 出处');
		expect(plainText(only(multi, 'figcaption'))).toBe('作者，出处');
		const credits = elements(tree, 'figcaption');
		expect(plainText(only(credits[0], 'em'))).toBe('晚报');
		expect(only(credits[0], 'a').properties.href).toBe('/a');
		expect(plainText(required(credits[1]))).toBe('末段');
		for (const [i, details] of elements(tree, 'details').entries()) {
			expect(details.properties.className).toEqual(['md-details']);
			expect(plainText(only(details, 'summary'))).toBe(['标题', '旧标题', '展开'][i]);
			expect(only(details, 'div').properties.className).toEqual(['md-details-body']);
		}
		expect(elements(tree, 'details')[1]?.properties.open).toBe(true);
		const poem = required(
			elements(tree, 'div').find((n) => n.properties.className?.toString() === 'md-poem'),
		);
		expect(elements(poem, 'p')).toHaveLength(2);
		expect(elements(poem, 'span').map(plainText)).toEqual(['甲 跨', '行', '丙', '末节']);
		expect(elements(poem, 'strong').map(plainText)).toEqual(['跨', '行']);
		for (const [kind, title] of Object.entries({
			note: '说明',
			tip: '技巧',
			important: '要点',
			warning: '注意',
			caution: '危险',
		}))
			expect((await render(`> [!${kind}]\n> 文`)).html).toContain(
				`class="md-callout-title">${title}</p>`,
			);
	});
	it('只识别指定的指令类型，其他写法逐字保留', async () => {
		for (const value of [
			'::other[**字**]{x=y}',
			':::other[原样]\n**行**\n:::',
			'::youtube{id=no}',
			'::youtube{id="x\\" onload=fixture"}',
			'::poem',
			':::youtube\n正文\n:::',
			'::youtube{id=dQw4w9WgXcQ extra=x}',
		]) {
			const tree = await document(value);
			expect(plainText(tree)).toBe(value);
			expect(elements(tree, 'figure')).toHaveLength(0);
			expect(elements(tree, 'strong')).toHaveLength(0);
		}
		for (const [provider, id, href] of [
			['youtube', 'dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
			['bilibili', 'BV1xx411c7mD', 'https://www.bilibili.com/video/BV1xx411c7mD/'],
		]) {
			const tree = await document(`::${provider}{id=${id}}`);
			expect(only(tree, 'figure').properties).toEqual({
				className: ['md-video'],
				dataId: id,
				dataProvider: provider,
			});
			expect(only(tree, 'a').properties.href).toBe(href);
		}
	});
	it('脚注按引用顺序编号、中文回链、与标题互不冲突', async () => {
		const result = await render(
			'[^先存]: 乙\n\n## fn-1\n\n## fnref-1-2\n\n## footnote-label\n\n甲[^后存]乙[^先存]再[^后存]\n\n[^后存]: 甲',
		);
		const tree = fragment(result.html);
		const ids = elements(tree).flatMap((n) =>
			typeof n.properties.id === 'string' ? [n.properties.id] : [],
		);
		expect(new Set(ids).size).toBe(ids.length);
		expect(result.headings.map((h) => h.id)).toEqual([
			'section-fn-1',
			'section-fnref-1-2',
			'footnote-label',
		]);
		const section = only(tree, 'section');
		expect(section.properties.className).toEqual(['md-footnotes']);
		expect(plainText(only(section, 'h2'))).toBe('注释');
		expect(elements(section, 'li').map((n) => n.properties.id)).toEqual(['fn-1', 'fn-2']);
		expect(elements(section, 'a').map((n) => n.properties.href)).toEqual([
			'#fnref-1',
			'#fnref-1-2',
			'#fnref-2',
		]);
		expect(elements(section, 'a')[1]?.properties.ariaLabel).toBe(
			'返回第 1 条注释的引用（第 2 处）',
		);
		expect(elements(section, 'a').map(plainText)).toEqual(['↑', '↑2', '↑']);
	});
	it('图片与卡片在列表中仍按独占段落处理，源码行号对应可见的块', async () => {
		const tree = fragment(
			(
				await createRenderer({ sourceLines: true }).render(
					'- ![甲](/one)  \n  ![乙](/two)\n\n- [旧标题](/posts/one/)\n\n> [!note] 标题\n> 正文',
					{ posts: new Map([['one', post]]) },
				)
			).html,
		);
		expect(elements(tree, 'figure').map((n) => n.properties.dataLine)).toEqual(['1', '2']);
		expect(only(tree, 'a').properties).toMatchObject({ className: ['md-postcard'], dataLine: '4' });
		expect(
			only(only(tree, 'aside'), 'div').children.find((n) => n.type === 'element')?.properties
				.dataLine,
		).toBe('7');
	});
	it('自定义双主题可同名，省略语言仍可写标题与强调行', async () => {
		const custom = createRenderer({
			themes: {
				light: {
					name: '同名',
					type: 'light',
					colors: { 'editor.foreground': '#123456' },
					settings: [],
				},
				dark: {
					name: '同名',
					type: 'dark',
					colors: { 'editor.foreground': '#abcdef' },
					settings: [],
				},
			},
		});
		const result = await custom.render(
			'~~~js\nlet tide;\n~~~\n\n~~~title="原始 记录" {2}\n上\n下\n~~~',
		);
		const [highlighted, plain] = elements(fragment(result.html), 'figure');
		const style = String(only(highlighted, 'pre').properties.style).toLowerCase();
		expect(style).toContain('--shiki-light:#123456');
		expect(style).toContain('--shiki-dark:#abcdef');
		expect(plain?.properties).toEqual({ className: ['md-code'], dataTitle: '原始 记录' });
		expect(
			only(plain, 'code')
				.children.filter((n) => n.type === 'element')
				.map((n) => n.properties.dataHighlight),
		).toEqual([undefined, '']);
	});
	it('表格区域、对齐、任务复选框', async () => {
		const tree = await document('|甲|乙|\n|:--|--:|\n|==中==|右|\n\n- [x] 已做\n- [ ] 待办');
		expect(only(tree, 'div').properties).toEqual({
			className: ['md-table'],
			role: 'region',
			ariaLabel: '表格',
			tabIndex: 0,
		});
		for (const cell of [...elements(tree, 'th'), ...elements(tree, 'td')])
			expect(cell.properties).toEqual({
				dataAlign: plainText(cell) === '甲' || plainText(cell) === '中' ? 'left' : 'right',
			});
		expect(plainText(only(tree, 'mark'))).toBe('中');
		expect(only(tree, 'ul').properties.className).toEqual(['md-tasklist']);
		expect(elements(tree, 'li').map((n) => n.properties)).toEqual([
			{ className: ['md-task'], dataChecked: '' },
			{ className: ['md-task'] },
		]);
		expect(elements(tree, 'input').map((n) => n.properties)).toEqual([
			{ type: 'checkbox', disabled: true, checked: true },
			{ type: 'checkbox', disabled: true },
		]);
	});
	it('摘要只取可公开的正文，并按码点和句读截断', () => {
		const md =
			'## 标题\n\n~~~\n代码\n~~~\n\n$$式$$\n\n![替代](/a "图注")\n\n|表|\n|---|\n|格|\n\n::youtube{id=dQw4w9WgXcQ}\n\n开\n篇，||剧情 **秘密**||看[水](/water) $x$  和 \u0060code\u0060。[^注]\n\n[^注]: 不收';
		expect(excerpt(md, 100)).toBe('开篇，看水 和 code。');
		expect(excerpt(md, 7)).toBe('开篇…');
		expect(excerpt('🌊🌙海岸', 3)).toBe('🌊🌙…');
		expect(excerpt('🌊岸', 1)).toBe('…');
		expect(excerpt('文字', 0)).toBe('');
	});
});
