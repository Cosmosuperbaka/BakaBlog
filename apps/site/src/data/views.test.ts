import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	buildPath,
	type ExportSnapshot,
	floors,
	maxVisitSeconds,
	visitPageSchema,
} from '@bakablog/contract';
import { XMLParser } from 'fast-xml-parser';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { buildFixture } from '../../fixtures/build.ts';
import { decoratePost } from './body.ts';
import { buildHead, jsonLd } from './head.ts';
import type { ImageRecord } from './images.ts';
import { publications, subscription } from './publications.ts';
import { type Content, prepareContent } from './render.ts';
import { absolute, urls } from './urls.ts';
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
		friends: content.friends.toReversed(),
	});
});

afterAll(() => rmSync(directory, { recursive: true, force: true }));

it('文章按时间倒序，上一篇更早，两端没有循环链接', () => {
	expect(data.posts.slice(0, 3).map(({ slug }) => slug)).toEqual(['compose', 'sea', 'sqlite']);
	expect(data.post('sea').previous?.slug).toBe('sqlite');
	expect(data.post('sea').next?.slug).toBe('compose');
	expect(data.post('compose').next).toBeNull();
	expect(data.post('solstice').previous).toBeNull();
});

it('全部文章按年月倒序分组，不按分类分', () => {
	expect(data.archive.map(({ year }) => year)).toEqual([2026, 2025]);
	expect(data.archive[0]?.months.map(({ month }) => month)).toEqual([
		12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1,
	]);
	const listed = data.archive.flatMap(({ months }) => months.flatMap(({ posts }) => posts));
	expect(listed).toEqual(data.posts);
});

it('按站点时区跨年分组；没有文章时各处都是空的', async () => {
	const [entry] = snapshot.posts;
	if (!entry) throw new Error('示例缺少文章');
	const prepared = await prepareContent(
		{ ...snapshot, posts: [{ ...entry, body: '跨年', publishedAt: '2025-12-31T16:05:00Z' }] },
		images,
		origin,
	);
	expect(prepared.posts[0]?.item.date).toEqual({ year: 2026, month: 1, day: 1 });
	const empty = createData({ ...content, posts: [] });
	expect(empty.archive).toEqual([]);
	expect(empty.pageInfo(urls.home).modified).toBeUndefined();
});

it('发布当天的改动不算更新，隔天再改才写明更新日期', async () => {
	const [entry] = snapshot.posts;
	if (!entry) throw new Error('示例缺少文章');
	const revised = async (contentUpdatedAt: string) => {
		const post = { ...entry, publishedAt: '2025-12-31T16:05:00Z', contentUpdatedAt };
		const prepared = await prepareContent({ ...snapshot, posts: [post] }, images, origin);
		return prepared.posts[0]?.item.revisedText;
	};
	expect(await revised('2026-01-01T15:59:00Z')).toBeNull();
	expect(await revised('2026-01-01T16:01:00Z')).toBe('2026 年 1 月 2 日');
});

it('导航固定三项，友链按次序排，标签去重', () => {
	expect(data.nav.map(({ url }) => url)).toEqual(['/posts/', '/friends/', '/about/']);
	expect(data.friends.map(({ name }) => name)).toEqual(['麦田', '南风']);
	expect(data.friends[0]?.avatar).toBeNull();
	expect(data.post('sea').tags).toEqual(['出门', '海']);
});

it('文章与关于页共用渲染器，保留特性、文章卡片和派生图', () => {
	const sea = data.post('sea').body;
	expect(sea.features.footnotes).toBe(true);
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
	expect(data.about.body.html).toContain('<h2');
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
});

/** 只渲染一段正文，用来看图怎么放、失效了怎么退。 */
async function renderBody(body: string, records = images) {
	const [entry] = snapshot.posts;
	if (!entry) throw new Error('示例缺少文章');
	const prepared = await prepareContent(
		{ ...snapshot, posts: [{ ...entry, title: '看海', body }] },
		records,
		origin,
	);
	return prepared.posts[0]?.body.html.replaceAll('\n', '');
}

const wave = '![浪](/media/wave/wave.png)';
it.each([
	['单张', wave, ['auto, (min-width: 48rem) 45rem, 100vw']],
	['宽图', '![浪](/media/wave/wave.png#wide)', ['auto, (min-width: 71rem) 63rem, 100vw']],
	['通栏图', '![浪](/media/wave/wave.png#full)', ['auto, (min-width: 71rem) 67rem, 100vw']],
	[
		'引用里的宽图伸不出去',
		'> ![浪](/media/wave/wave.png#wide)',
		['auto, (min-width: 48rem) 45rem, 100vw'],
	],
	['并排两张', `${wave}${wave}`, Array(2).fill('auto, (min-width: 71rem) 31.5rem, 50vw')],
	['夹在字里', `看${wave}去`, ['auto, 3rem']],
])('按版面上的宽度给浏览器挑图：%s', async (_, body, expected) => {
	const html = (await renderBody(body)) ?? '';
	const sizes = [...html.matchAll(/<img[^>]* sizes="([^"]+)"/gu)].map((match) => match[1]);
	expect(sizes).toEqual(expected);
	expect(html).toContain('<source type="image/avif" srcset="/media/wave.avif');
	expect(html).toContain('style="--placeholder: #012345"');
});

it('会动的图先给整段的动画，不想看动效的读者只看第一帧', async () => {
	const moving = images.map((record) => ({
		...record,
		asset: { ...record.asset, motion: [{ width: 480, webp: '/media/moving.webp' }] },
	}));
	expect(await renderBody(wave, moving)).toContain(
		'<picture><source type="image/webp" media="(prefers-reduced-motion: no-preference)" srcset="/media/moving.webp 480w" ',
	);
});

it.each([
	['有替代文字', '![浪](/media/gone/a.png)', '<span class="md-alt">浪</span></figure>'],
	['有图注', '![](/media/gone/a.png "图注")', '"><figcaption>图注</figcaption></figure>'],
	['站外图', '![浪](https://example.com/a.png)', '<span class="md-alt">浪</span></figure>'],
	['引用式', '![浪][a]\n\n[a]: /media/gone/a.png', '<span class="md-alt">浪</span></figure>'],
	['夹在字里', '看![浪](/media/gone/a.png)去', '<p>看浪去</p>'],
	['链接', '[原图](/media/gone/a.png)', '<p><a>原图</a></p>'],
	['坏编码的链接', '[原图](/media/gone/%E0%A4%A)', '<p><a>原图</a></p>'],
	['带链接的图', '[![浪](/media/gone/a.png)](/posts/)', '浪</span></a></figure>'],
	['字里带链接的图', '看[![](/media/gone/a.png)](/posts/)海', '<p>看海</p>'],
])('图片失效时退成文字，不中断构建：%s', async (_, body, expected) => {
	const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
	expect(await renderBody(body)).toContain(expected);
	if (body.includes('gone'))
		expect(warn).toHaveBeenCalledExactlyOnceWith(
			expect.stringMatching(/《看海》.*\/media\/gone\//u),
		);
	else expect(warn).not.toHaveBeenCalled();
	warn.mockRestore();
});

it('没有替代文字也没有图注的失效图不留空框，图组只剩一张就按单张排', async () => {
	const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
	const gone = '![](/media/gone/a.png)';
	expect(await renderBody(`甲\n\n${gone}\n\n[${gone}](/posts/)\n\n${gone}${gone}\n\n乙`)).toBe(
		'<p>甲</p><p>乙</p>',
	);
	expect(await renderBody(`${gone}${wave}`)).toMatch(
		/^<figure class="md-figure" data-size="normal"><picture>/u,
	);
	expect(await renderBody(`${gone}${wave}${wave}`)).toMatch(
		/^<div class="md-gallery" data-count="2">/u,
	);
	warn.mockRestore();
});

it('封面与头像的图没了就按没有图排', async () => {
	const [entry] = snapshot.posts;
	if (!entry) throw new Error('示例缺少文章');
	const cover = { mediaId: 'gone', alt: '' };
	const prepared = await prepareContent(
		{
			...snapshot,
			site: { ...snapshot.site, author: { ...snapshot.site.author, avatar: cover } },
			posts: [{ ...entry, cover }],
		},
		images,
		origin,
	);
	expect(prepared.posts[0]?.item.cover).toBeNull();
	expect(prepared.site.author.avatar).toBeNull();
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

it('CMS 收这个前台的投稿、站点与单篇开关都打开时才能提交', async () => {
	expect(data.post('sea').discussion).toMatchObject({ enabled: true, endpoint: null });
	expect(data.friendApply).toEqual({ enabled: true, endpoint: null });
	const cms = 'https://cms.example.com';
	const submissions = { origin: cms, readerOrigin: origin };
	const open = createData({ ...content, submissions });
	expect(open.guestbook.endpoint).toBe(cms + buildPath('commentSubmit'));
	expect(open.post('sea').discussion.endpoint).toBe(cms + buildPath('commentSubmit'));
	expect(open.post('library').discussion).toMatchObject({ enabled: false, endpoint: null });
	expect(open.friendApply.endpoint).toBe(cms + buildPath('friendApply'));
	const elsewhere = createData({
		...content,
		submissions: { ...submissions, readerOrigin: 'https://www.example.com' },
	});
	expect(elsewhere.guestbook).toMatchObject({ enabled: true, endpoint: null });
	expect(elsewhere.friendApply.endpoint).toBeNull();
	const site = { ...snapshot.site, commentsEnabled: false, friendApplyEnabled: false };
	const closed = createData(
		await prepareContent({ ...snapshot, submissions, site }, images, origin),
	);
	expect(closed.guestbook.endpoint).toBeNull();
	expect(closed.post('sea').discussion.endpoint).toBeNull();
	expect(closed.post('sea').discussion.floors).toHaveLength(2);
	expect(closed.friendApply).toEqual({ enabled: false, endpoint: null });
});

it('设置开着、CMS 也收这个前台时才统计，每一页都知道自己算哪一页', () => {
	const cms = 'https://cms.example.com';
	const submissions = { origin: cms, readerOrigin: origin };
	expect(data.visits).toBeNull();
	expect(createData({ ...content, submissions }).visits).toEqual({
		start: `${cms}/api/public/visits`,
		progress: `${cms}/api/public/visits/:id`,
		most: maxVisitSeconds,
	});
	const elsewhere = { ...submissions, readerOrigin: 'https://www.example.com' };
	expect(createData({ ...content, submissions: elsewhere }).visits).toBeNull();
	const site = { ...content.site, analytics: false };
	expect(createData({ ...content, submissions, site }).visits).toBeNull();
	for (const { url, visit } of data.routes) {
		if (visit.kind === 'missing') expect(url).toBe(urls.notFound);
		else expect(visitPageSchema.parse(visit)).toEqual(visit);
	}
	expect(data.pageInfo('/posts/sea/').visit).toEqual({ kind: 'post', slug: 'sea' });
});

it('每类页面的 head 有绝对地址、分享图和结构化数据，文章使用内容修改时间', () => {
	for (const route of data.routes) {
		const head = buildHead(data, route);
		expect(head.description.length).toBeGreaterThan(0);
		// 找不到的页面会出现在任何地址上，不声明规范地址。
		expect(head.canonical).toBe(
			route.url === urls.notFound ? undefined : absolute(route.url, origin),
		);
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
			{ position: 1, name: 'BakaBlog' },
			{ position: 2, name: '文章' },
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
	const { html: page } = decoratePost(sample.post(entry.slug).body.html);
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
	const { rss, json } = subscription(data);
	const parsed = new XMLParser({ parseTagValue: false }).parse(rss);
	expect(json.items).toHaveLength(13);
	const first = json.items[1];
	expect(parsed.rss.channel.item[1]['content:encoded']).toBe(first?.content_html);
	expect(first?.content_html).toContain('https://example.com/media/wave.avif');
	expect(first?.content_html).toContain('https://example.com/posts/sea/#fn-1');
	expect(first?.content_html).toContain('后来查到了');
	expect(first?.tags).toEqual(['生活', '出门', '海']);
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
	// 说不上什么时候改过的页面不写日期，免得每次构建都像刚更新。
	expect(sitemap).toContain('/friends/</loc></url>');
});

it('404 的字体样式不能产生供 Pagefind 误读的 HTML 目录', () => {
	expect(urls.fontStyle(urls.notFound)).toBe('/fonts/pages/404.css');
	const assets = data.routes.map(({ url }) => urls.fontStyle(url));
	expect(new Set(assets).size).toBe(assets.length);
	for (const path of assets) expect(path).not.toMatch(/\.html\//iu);
});
