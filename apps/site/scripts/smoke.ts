import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { channelSchema, exportSnapshotSchema } from '@bakablog/contract';
import { XMLParser } from 'fast-xml-parser';
import { fromHtml } from 'hast-util-from-html';
import sharp from 'sharp';
import { visit } from 'unist-util-visit';
import { absolute, getData, urls } from '../src/data/index.ts';
import { builtFile, cache, digest, dist } from './files.ts';

const data = getData();
const snapshot = exportSnapshotSchema.parse(
	JSON.parse(readFileSync(join(cache, 'snapshot.json'), 'utf8')),
);
const originals = new Set(snapshot.media.map((media) => media.sha256));
const read = (url: string) => readFileSync(builtFile(url), 'utf8');
const parseXml = (url: string) => {
	const text = read(url);
	return new XMLParser({ isArray: (name) => name === 'item' || name === 'url' }).parse(text);
};
const paths = [
	urls.home,
	urls.archive,
	urls.notes,
	urls.projects,
	urls.albums,
	urls.tags,
	urls.series,
	urls.friends,
	urls.guestbook,
	urls.search,
	urls.notFound,
	...channelSchema.options.map(urls.channel),
	...snapshot.posts.map((post) => urls.post(post.slug)),
	...snapshot.albums.map((album) => urls.album(album.slug)),
	...snapshot.pages.map((page) => urls.page(page.slug)),
	...data.tags.map((tag) => tag.url),
	...data.series.map((group) => group.url),
];
for (const url of paths) {
	const html = read(url);
	assert.match(html, /<h1[ >]/u, url);
	assert.match(html, /<link rel="canonical"/u, url);
	assert.match(html, /property="og:image"/u, url);
	const tree = fromHtml(html);
	visit(tree, 'element', ({ tagName, properties }) => {
		// 内联脚本只允许结构化数据与首帧前定昼夜的那一段（data-early，只读本机偏好）。
		if (tagName === 'script' && !properties.src && properties.dataEarly === undefined)
			assert.equal(properties.type, 'application/ld+json', url);
		if (typeof properties.src === 'string') {
			assert.ok(
				tagName === 'script'
					? properties.src.startsWith('/_astro/')
					: properties.src.startsWith(urls.media),
				`${url} 加载了非派生资源：${properties.src}`,
			);
			assert.ok(existsSync(builtFile(properties.src)), properties.src);
		}
		if (typeof properties.srcSet === 'string') {
			for (const candidate of properties.srcSet.split(',')) {
				const path = candidate.trim().split(/\s+/u)[0];
				assert.ok(path?.startsWith(urls.media) && existsSync(builtFile(path)), candidate);
			}
		}
	});
	const css = read(urls.fontStyle(url));
	assert.ok(css.includes('ascent-override'), url);
	for (const [, path] of css.matchAll(/url\("([^"]+)"\)/gu))
		assert.ok(path && existsSync(builtFile(path)), path);
	assert.ok(JSON.parse(read(urls.tables(url))).serif.advances.length, url);
}
for (const { from, to } of data.redirects) {
	assert.ok(read(from).includes(`href="${absolute(to, data.origin)}"`), from);
	assert.ok(read(urls.redirects).includes(`${from} ${to} 301`), from);
}
for (const channel of [undefined, ...channelSchema.options]) {
	const rss = parseXml(urls.feed('rss', channel));
	const json = JSON.parse(read(urls.feed('json', channel)));
	assert.equal(rss.rss.channel.item?.length ?? 0, data.feed(channel).length);
	assert.equal(json.items.length, data.feed(channel).length);
}
const sitemap = parseXml(urls.sitemap);
assert.equal(
	sitemap.urlset.url.length,
	data.routes.filter((route) => !route.noindex && !route.post?.canonicalUrl).length,
);
assert.ok(read(urls.robots).includes(absolute(urls.sitemap, data.origin)));
assert.equal(JSON.parse(read(urls.manifest)).name, data.site.title);
assert.ok(existsSync(join(dist, 'pagefind', 'pagefind.js')));
for (const url of [
	urls.linkCard(),
	...data.posts.flatMap(({ slug }) => [urls.linkCard(slug), urls.shareCard(slug)]),
]) {
	assert.equal((await sharp(builtFile(url)).metadata()).format, 'png', url);
}
const sizes = { fonts: 0, images: 0, other: 0 };
for (const path of readdirSync(dist, { recursive: true, encoding: 'utf8' })) {
	const file = join(dist, path);
	const stat = statSync(file);
	if (/\.html$/iu.test(path)) assert.ok(stat.isFile(), `Pagefind 会误读同名目录：${path}`);
	if (!stat.isFile()) continue;
	const url = `/${path.replaceAll('\\', '/')}`;
	const image = /\.(?:png|gif|jpe?g|webp|avif)$/i.test(path);
	if (url.startsWith(urls.media)) {
		assert.match(url, /\/[a-f0-9]{24}-\d+\.(?:avif|webp)$/u);
		const metadata = await sharp(file).metadata();
		assert.ok(!metadata.exif && !metadata.iptc && !metadata.xmp && !metadata.icc, path);
	}
	if (image) assert.ok(!originals.has(digest(readFileSync(file))), path);
	sizes[url.startsWith(urls.fonts) ? 'fonts' : image ? 'images' : 'other'] += stat.size;
}
console.log(
	`已检查 ${paths.length} 个页面、${data.redirects.length} 个跳转和六份订阅，产物字节数：`,
	sizes,
);
