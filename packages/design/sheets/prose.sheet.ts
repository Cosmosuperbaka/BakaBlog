/**
 * 正文样张：一篇生活向、一篇技术向的完整文章，外加一张「全部写法」。改 prose.css 之后看这几张。
 * 样文在 prose/ 下，用渲染器渲染成真实的 HTML；首字与标题锚点由页面负责，这里用 transform 钩子补上。
 */
import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { PostCard, RenderOptions } from '@bakablog/markdown/render';
import { createRenderer } from '@bakablog/markdown/render';
import { dark, light } from '../code-theme.ts';
import { escapeXml } from '../svg.ts';
import { designDir, type Sheet } from './page.ts';
import { writeMedia } from './prose/media.ts';

type Root = Parameters<NonNullable<RenderOptions['transform']>>[0];
type Element = Extract<Root['children'][number], { type: 'element' }>;
type Channel = PostCard['channel'];

const here = join(import.meta.dirname, 'prose');
const graphemes = new Intl.Segmenter('zh', { granularity: 'grapheme' });

const posts = new Map<string, PostCard>([
	[
		'harbor-notes',
		{
			title: '河港手记',
			summary: '早班车绕过河港，沿岸的门扇才一扇扇打开。退潮以后，石阶一级一级露出来。',
			channel: 'life',
			publishedAt: '2026-10-03',
			dateText: '十月初三',
		},
	],
	[
		'sqlite-everything',
		{
			title: '用 SQLite 存下一切',
			summary: '一个人的博客用不着数据库集群。讲讲单文件数据库怎么扛住内容、媒体索引和全文检索。',
			channel: 'tech',
			publishedAt: '2026-10-17',
			dateText: '2026-10-17',
		},
	],
]);

const isElement = (node: Root['children'][number] | undefined): node is Element =>
	node?.type === 'element';

/** 标题末尾补一个锚点链接。 */
function anchors(tree: Root) {
	for (const node of tree.children) {
		if (!isElement(node) || !/^h[234]$/.test(node.tagName)) continue;
		const id = node.properties.id;
		if (typeof id !== 'string') continue;
		node.children.push({
			type: 'element',
			tagName: 'a',
			properties: { className: ['md-anchor'], href: `#${id}`, ariaLabel: '本节链接' },
			children: [{ type: 'text', value: '#' }],
		});
	}
}

/** 文字就是网址本身的链接加上 md-url，长网址才能在任意处折行。 */
function urls(parent: Root | Element) {
	for (const node of parent.children) {
		if (!isElement(node)) continue;
		const [only] = node.children;
		if (
			node.tagName === 'a' &&
			node.children.length === 1 &&
			only?.type === 'text' &&
			only.value === node.properties.href
		) {
			node.properties.className = ['md-url'];
		}
		urls(node);
	}
}

/** 把第一段的首字包成 span.md-dropcap；开头是引号、括号时连同后一个字一起包。 */
function dropcap(tree: Root) {
	const first = tree.children.find(
		(node): node is Element => isElement(node) && node.tagName === 'p',
	);
	const text = first?.children[0];
	if (!first || text?.type !== 'text') return;
	const parts = [...graphemes.segment(text.value)].map((part) => part.segment);
	const count = /^[「『“‘（《]/u.test(parts[0] ?? '') ? 2 : 1;
	text.value = parts.slice(count).join('');
	first.children.unshift({
		type: 'element',
		tagName: 'span',
		properties: { className: ['md-dropcap'] },
		children: [{ type: 'text', value: parts.slice(0, count).join('') }],
	});
}

async function katexStyles() {
	const path = 'node_modules/@bakablog/markdown/node_modules/katex/dist/katex.min.css';
	await access(join(designDir, path));
	return path;
}

export default async function prose(): Promise<Sheet[]> {
	const [{ media, resolveImage }, katex] = await Promise.all([writeMedia(), katexStyles()]);
	const css = await readFile(join(here, 'sheet.css'), 'utf8');
	const styles = ['prose.css', katex];
	const context = { media, posts, resolveImage };

	async function render(markdown: string, channel: Channel) {
		const renderer = createRenderer({
			themes: { light, dark },
			transform(tree) {
				anchors(tree);
				urls(tree);
				if (channel === 'life') dropcap(tree);
			},
		});
		return (await renderer.render(markdown, context)).html;
	}
	const read = (name: string) => readFile(join(here, name), 'utf8');
	const article = async (name: string, channel: Channel, title: string, meta: string) =>
		`<main class="paper">
<header class="post-head"><h1>${escapeXml(title)}</h1><p>${escapeXml(meta)}</p></header>
<article class="prose" data-channel="${channel}">${await render(await read(name), channel)}</article>
</main>`;

	const life: Sheet = {
		name: 'prose-life',
		title: '正文：生活向',
		styles,
		css,
		body: await article(
			'life.md',
			'life',
			'雨停之后去看海',
			'生活　二〇二六年十一月二十三日　约六分钟',
		),
	};
	const tech: Sheet = {
		name: 'prose-tech',
		title: '正文：技术向',
		styles,
		css,
		body: await article('tech.md', 'tech', '给博客写一个排版引擎', '技术　2026-12-08　约 14 分钟'),
	};
	return [life, tech, await everything(render, styles, css)];
}

type Render = (markdown: string, channel: Channel) => Promise<string>;

/** 「全部写法」：每种元素与它的各种状态，以及「着重」几种做法的并排比较。 */
async function everything(render: Render, styles: string[], css: string): Promise<Sheet> {
	const all = await readFile(join(here, 'all.md'), 'utf8');
	const strongSample = [
		'纯中文：雨停以后，**潮水会把脚印带走**，石阶一级一级露出来。',
		'西文：the sea **never remembers** what the tide took away.',
		'混排：先跑一遍 **pnpm verify 再提交**，不要等 CI 报错。',
	].join('\n\n');
	const variants: readonly (readonly [string, string])[] = [
		['strong-dots', '着重号（选定）'],
		['strong-gilt', '金泥划线'],
		['strong-color', '换朱砂色'],
		['strong-kai', '楷体加重一档'],
	];
	const compare = (
		await Promise.all(
			variants.map(
				async ([name, label]) =>
					`<section><h3>${label}</h3><div class="prose ${name}" data-channel="tech">${await render(strongSample, 'tech')}</div></section>`,
			),
		)
	).join('\n');
	const revealed = (await render('显现后的剧透：||藏在**船舷**下的小猫||。', 'tech')).replace(
		'class="md-spoiler"',
		'class="md-spoiler" data-revealed',
	);
	const wideTable = `| ${Array.from({ length: 65 }, (_, i) => `列${i + 1}`).join(' | ')} |\n| ${Array.from({ length: 65 }, () => '-').join(' | ')} |`;
	const deep = `${'>'.repeat(101)} 嵌套超过上限的文章整篇按原文显示。`;
	const lifeSample = await render(
		'生活向的第一段：首字下沉两行，落在一方金笺上，后面的字绕着它排。这一段要写得足够长，长到第三行回到版心的左边，好看出金笺的下沿与第二行的字是不是对齐。\n\n第二段段首缩进两字，段间不空行。引文、图与列表照旧空一行。',
		'life',
	);
	return {
		name: 'prose-all',
		title: '正文：全部写法',
		styles,
		css,
		body: `<main class="paper">
<p class="label">技术向的版式（段间空行、不缩进）</p>
<article class="prose" data-channel="tech">${await render(all, 'tech')}
${revealed}</article>
</main>
<main class="paper">
<p class="label">生活向的版式（首字、段首缩进）</p>
<article class="prose" data-channel="life">${lifeSample}</article>
</main>
<main class="paper">
<p class="label">降级为纯文本：列数超过上限的表格、嵌套超过上限的整篇</p>
<article class="prose" data-channel="tech">${await render(wideTable, 'tech')}${await render(deep, 'tech')}</article>
</main>
<main class="paper compare-paper">
<p class="label">「着重」的四种做法：纯中文、西文、混排</p>
<div class="compare">${compare}</div>
</main>`,
	};
}
