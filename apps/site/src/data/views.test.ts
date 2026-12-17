import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPath, type ExportSnapshot, floors } from '@bakablog/contract';
import { XMLParser } from 'fast-xml-parser';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { buildFixture } from '../../fixtures/build.ts';
import { decorateBody } from './article.ts';
import { buildHead, jsonLd } from './head.ts';
import type { ImageRecord } from './images.ts';
import { publications, subscription } from './publications.ts';
import { type Content, prepareContent } from './render.ts';
import { absolute, segment, urls } from './urls.ts';
import { createData, type SiteData } from './views.ts';

const origin = 'https://example.com';
const directory = mkdtempSync(join(tmpdir(), 'site-views-'));
let snapshot: ExportSnapshot;
let content: Content;
let data: SiteData;
let images: ImageRecord[];

beforeAll(async () => {
	snapshot = await buildFixture(directory);
	images = snapshot.media.map(({ id, path, width, height }) => ({
		id,
		path,
		asset: {
			src: `/media/${id}.webp`,
			width,
			height,
			placeholder: '#012345',
			variants: [{ width, height, webp: `/media/${id}.webp`, avif: `/media/${id}.avif` }],
		},
	}));
	content = await prepareContent(snapshot, images, origin);
	data = createData({
		...content,
		posts: content.posts.toReversed(),
		pages: content.pages.toReversed(),
		notes: content.notes.toReversed(),
		projects: content.projects.toReversed(),
		albums: content.albums.toReversed(),
		friends: content.friends.toReversed(),
	});
});

afterAll(() => rmSync(directory, { recursive: true, force: true }));

it('时间线与置顶分开，上一篇更早，边界没有循环链接', () => {
	expect(data.posts.slice(0, 3).map(({ slug }) => slug)).toEqual(['compose', 'sea', 'sqlite']);
	expect(data.pinned.map(({ slug }) => slug)).toEqual(['compose']);
	expect(data.post('sea').previous?.slug).toBe('sqlite');
	expect(data.post('sea').next?.slug).toBe('compose');
	expect(data.post('compose').next).toBeNull();
	expect(data.post('solstice').previous).toBeNull();
	expect(data.channels.map(({ key, posts }) => [key, posts.length])).toEqual([
		['life', 7],
		['tech', 6],
	]);
});

it('系列按 order 而不是发布时间排序，相关性兼顾系列、标签、栏目与新旧', () => {
	expect(data.series[0]?.posts.map(({ slug }) => slug)).toEqual(['static', 'draft', 'agent']);
	const post = data.post('draft');
	expect(post.seriesPrevious?.slug).toBe('static');
	expect(post.seriesNext?.slug).toBe('agent');
	expect(data.post('agent').seriesNext).toBeNull();
	expect(post.related.map(({ slug }) => slug)).toEqual(['agent', 'static', 'sqlite']);
	expect(data.post('sea').related[0]?.slug).toBe('pier');
	expect(data.post('compose').related.some((other) => other.slug === 'compose')).toBe(false);
});

it('同篇相同标签只计一次，标签按篇数排列，标签列表按时间倒序', () => {
	const copy = structuredClone(content);
	copy.posts.find(({ item }) => item.slug === 'sea')?.item.tags.push('出门');
	const tags = createData(copy).tags;
	expect(tags[0]).toMatchObject({ name: '出门', count: 4 });
	expect(tags[0]?.posts.map(({ slug }) => slug)).toEqual(['sea', 'pier', 'lost', 'library']);
});

it('归档月份倒序，花历按一至十二月补零，文章总字数只累加一次', () => {
	expect(data.archive.map(({ year, count }) => [year, count])).toEqual([
		[2026, 12],
		[2025, 1],
	]);
	expect(data.archive[0]?.months.map(({ month }) => month)).toEqual([
		12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1,
	]);
	expect(data.stats.years[1]?.months).toEqual(Array(12).fill(1));
	expect(data.stats.years[0]?.months).toEqual([...Array(11).fill(0), 1]);
	expect(data.stats).toMatchObject({
		postCount: 13,
		startedAt: '2025-12-21T04:00:00.000Z',
		words: data.posts.reduce((sum, item) => sum + item.words, 0),
	});
	expect(data.post('sea').flower).toEqual({ month: 11, seed: '雨停之后去看海' });
	expect(data.post('sea').words).toBeGreaterThan(200);
	expect(data.post('sea').readingMinutes).toBe(2);
});

it('按站点时区跨年分组；空时间线不虚构建站日', async () => {
	const [entry] = snapshot.posts;
	if (!entry) throw new Error('示例缺少文章');
	const prepared = await prepareContent(
		{ ...snapshot, posts: [{ ...entry, body: '跨年', publishedAt: '2025-12-31T16:05:00Z' }] },
		images,
		origin,
	);
	expect(prepared.posts[0]?.item).toMatchObject({ year: 2026, flower: { month: 1 } });
	const empty = createData({ ...content, posts: [] });
	expect(empty.stats).toEqual({ postCount: 0, words: 0, years: [], startedAt: null });
	expect(empty.archive).toEqual([]);
	expect(empty.channels.every((channel) => channel.posts.length === 0)).toBe(true);
});

it('导航只列可见页面，非文章实体也排序，照片与封面共享同一派生结果', () => {
	expect(data.pages.map(({ slug }) => slug)).toEqual(['about', 'now']);
	expect(data.nav.map(({ url }) => url)).toContain('/about/');
	expect(data.nav.map(({ url }) => url)).not.toContain('/now/');
	expect(data.friends[0]?.name).toBe('麦田');
	expect(data.projects[0]?.name).toBe('忘却之庭');
	expect(data.albums[0]?.slug).toBe('winter');
	expect(data.albums[1]?.photos[0]?.src).toEqual(data.post('sea').cover?.src);
	expect(data.notes[0]?.id).toBe('flowers');
});

it('正文、短记和独立页共用渲染器，保留目录、特性、文章卡片和派生图', () => {
	const sea = data.post('sea').body;
	expect(sea.features.footnotes).toBe(true);
	expect(sea.headings.map(({ text }) => text)).toEqual(['防波堤上的人', '堤下的小店', '回程']);
	expect(sea.html).toContain('wave.avif');
	expect(sea.html).toContain('wave.webp');
	expect(sea.html).not.toContain('wave.png');
	expect(data.post('compose').body.features).toMatchObject({
		math: true,
		code: true,
		mermaid: true,
		table: true,
	});
	expect(data.post('agent').body.html).toContain('md-postcard');
	expect(data.notes[1]?.body.html).toContain('<code');
	expect(data.pages[1]?.body.headings[0]?.text).toBe('十二月');
});

it('正文原图链接也要改写，外部图片不能让静态阅读发起第三方请求', async () => {
	const [entry] = snapshot.posts;
	if (!entry) throw new Error('示例缺少文章');
	const body =
		'[![浪](/media/wave/wave.png#wide)](/media/wave/wave.png)\n\n![外图](https://example.com/other.png)';
	const rendered = await prepareContent(
		{ ...snapshot, posts: [{ ...entry, body }] },
		images,
		origin,
	);
	const html = rendered.posts[0]?.body.html;
	expect(html).toContain('href="/media/wave.webp"');
	expect(html).not.toContain('.png');
	expect(html).toContain('外图');
	await expect(
		prepareContent(
			{ ...snapshot, posts: [{ ...entry, body }] },
			images.filter((image) => image.id !== 'wave'),
			origin,
		),
	).rejects.toThrow(/图片/);
});

it('回复按父楼归入，无父楼的回复不展示，站主身份不丢失', () => {
	const comments = snapshot.posts.find((post) => post.slug === 'sea')?.comments ?? [];
	const root = comments[0];
	if (!root) throw new Error('示例缺少根留言');
	const threads = floors([...comments.toReversed(), { ...root, id: 'other', parentId: 'missing' }]);
	expect(threads.map(({ floor, id }) => [floor, id])).toEqual([
		[1, '1'],
		[2, '4'],
	]);
	expect(threads[0]?.replies.map(({ id, isOwner }) => [id, isOwner])).toEqual([
		['2', true],
		['3', false],
	]);
	expect(data.guestbook.floors[0]?.replies[0]?.isOwner).toBe(true);
});

it('只有公开地址与站点、单篇或留言板开关同时允许时才能提交', async () => {
	expect(data.post('sea').discussion).toMatchObject({
		enabled: true,
		canSubmit: false,
		endpoint: null,
	});
	expect(data.guestbook.canSubmit).toBe(false);
	const enabled = createData(content, origin);
	expect(enabled.guestbook.endpoint).toBe(origin + buildPath('commentSubmit'));
	expect(enabled.post('sea').discussion.canSubmit).toBe(true);
	expect(enabled.post('library').discussion.canSubmit).toBe(false);
	const closed = createData(
		await prepareContent(
			{ ...snapshot, site: { ...snapshot.site, commentsEnabled: false } },
			images,
			origin,
		),
		origin,
	);
	expect(closed.guestbook.canSubmit).toBe(false);
	expect(closed.post('sea').discussion.canSubmit).toBe(false);
	expect(closed.post('sea').discussion.floors).toHaveLength(2);
});

it('每类页面的 head 有绝对地址、分享图和结构化数据，文章使用内容修改时间', () => {
	for (const route of data.routes) {
		const head = buildHead(data, route);
		expect(head.description.length).toBeGreaterThan(0);
		expect(head.canonical).toBe(absolute(route.url, origin));
		expect(head.twitter['twitter:image']).toBe(head.openGraph['og:image']);
		expect(head.structured['@graph'].slice(0, 3).map((entry) => entry['@type'])).toEqual([
			'WebSite',
			'Person',
			'BreadcrumbList',
		]);
		expect(head.noindex).toBe([urls.search, urls.notFound].includes(route.url));
	}
	const item = data.posts[0];
	if (!item) throw new Error('示例缺少文章');
	const info = data.pageInfo(item.url);
	const head = buildHead(data, {
		...info,
		post: { ...item, canonicalUrl: 'https://example.com/first/', updatedAt: snapshot.generatedAt },
	});
	expect(head.canonical).toBe('https://example.com/first/');
	expect(head.openGraph).toMatchObject({
		'og:type': 'article',
		'article:published_time': item.publishedAt,
		'article:modified_time': item.contentUpdatedAt,
	});
	expect(head.structured['@graph'][2]).toMatchObject({
		itemListElement: [
			{ position: 1, name: '忘却之庭' },
			{ position: 2, name: '技术' },
			{ position: 3, name: item.title },
		],
	});
	expect(head.structured['@graph'][3]).toMatchObject({
		'@type': 'BlogPosting',
		dateModified: item.contentUpdatedAt,
	});
	expect(jsonLd({ title: '</script>' })).not.toContain('<');
});

it('文章整图排除搜索，订阅按原顺序还原成功和失败的图表并转义源码', async () => {
	const [entry] = snapshot.posts;
	if (!entry) throw new Error('示例缺少文章');
	const sources = ['graph LR\n甲 --> 乙', 'pie\n"<标签>": 2', 'sequenceDiagram\n甲->>乙: 收到'];
	const body = sources.map((s) => `~~~mermaid\n${s}\n~~~`).join('\n\n');
	const sample = createData(
		await prepareContent({ ...snapshot, posts: [{ ...entry, body }] }, images, origin),
	);
	const page = decorateBody(sample.post(entry.slug).body.html, 'tech').html;
	expect(page.match(/<figure class="md-mermaid"[^>]*data-pagefind-ignore/g)).toHaveLength(3);
	expect(page.match(/<svg /g)).toHaveLength(2);
	expect(page).not.toContain('graph LR');
	const { rss, json } = subscription(sample);
	const html = json.items[0]?.content_html;
	expect(
		new XMLParser({ parseTagValue: false }).parse(rss).rss.channel.item['content:encoded'],
	).toBe(html);
	expect(html).not.toContain('<svg');
	expect(html).not.toContain('data-error');
	expect(html).not.toContain('<标签>');
	expect(html).toMatch(/graph LR[\s\S]*pie[\s\S]*&(?:lt|#x3C);标签[\s\S]*sequenceDiagram/);
	expect(html?.match(/md-mermaid-source/g)).toHaveLength(3);
});

it('RSS 与 JSON Feed 输出等价全文，图片候选、引用和脚注均为绝对地址', () => {
	const { rss, json } = subscription(data, 'life');
	const parsed = new XMLParser({ parseTagValue: false }).parse(rss);
	expect(json.items).toHaveLength(7);
	const first = json.items[0];
	expect(parsed.rss.channel.item[0]['content:encoded']).toBe(first?.content_html);
	expect(first?.content_html).toContain('https://example.com/media/wave.avif');
	expect(first?.content_html).toContain('https://example.com/posts/sea/#fn-1');
	expect(first?.content_html).toContain('后来查到了');
	expect(subscription(data, 'tech').json.items).toHaveLength(6);
	expect(subscription(data).json.items).toHaveLength(13);
});

it('文章改名时旧地址去重且现址优先，站点地图只列应索引的新地址', () => {
	const copy = structuredClone(content);
	copy.posts[0]?.previousSlugs.push('line-breaks', 'sea');
	const changed = createData(copy);
	expect(changed.redirects.map(({ from }) => from)).toEqual([
		'/posts/line-breaks/',
		'/posts/typesetting/',
	]);
	const files = publications(changed);
	expect(files.get(urls.redirects)).toContain('/posts/line-breaks/ /posts/compose/ 301');
	const sitemap = files.get(urls.sitemap);
	expect(sitemap).not.toContain('line-breaks');
	expect(sitemap).not.toContain('/search/');
	expect(sitemap).toContain('/posts/compose/</loc><lastmod>2026-12-10T11:00:00Z</lastmod>');
	expect(sitemap).toContain('/tags/%E6%B5%B7/');
});

it('404 与含扩展名的标签不能产生供 Pagefind 误读的 HTML 目录', () => {
	expect(urls.fontStyle(urls.notFound)).toBe('/fonts/pages/404.css');
	expect(urls.tables(urls.notFound)).toBe('/fonts/pages/404.json');
	const paths = [
		...data.routes.map(({ url }) => url),
		urls.tag('a.html'),
		urls.collection('说明.HTML'),
	];
	const assets = paths.flatMap((url) => [urls.fontStyle(url), urls.tables(url)]);
	expect(new Set(assets).size).toBe(assets.length);
	for (const path of [...paths, ...assets]) expect(path).not.toMatch(/\.html\//iu);
	expect(segment('C/C++')).not.toContain('/');
	expect(segment('..')).not.toBe('..');
	expect(segment('CON')).not.toBe('CON');
});
