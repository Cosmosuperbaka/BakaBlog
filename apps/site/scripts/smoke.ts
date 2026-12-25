import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { exportSnapshotSchema } from '@bakablog/contract';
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
const paths = data.routes.map((route) => route.url);
for (const post of snapshot.posts) assert.ok(paths.includes(urls.post(post.slug)), post.slug);
for (const url of paths) {
	const html = read(url);
	assert.match(html, /<h1[ >]/u, url);
	// 找不到的页面会出现在任何地址上，只有它不声明规范地址。
	assert.equal(html.includes('<link rel="canonical"'), url !== urls.notFound, url);
	assert.match(html, /property="og:image"/u, url);
	const tree = fromHtml(html);
	const styles: string[] = [];
	const scripts: string[] = [];
	let math = false;
	let prose = false;
	/** 读到这里为止页面立下的规矩：只跑哪些脚本。 */
	let policy = '';
	visit(tree, 'element', ({ tagName, properties, children }) => {
		if (tagName === 'meta' && properties.httpEquiv?.toString() === 'Content-Security-Policy')
			policy = String(properties.content);
		if (tagName === 'script' && properties.type !== 'application/ld+json') {
			assert.match(policy, /script-src 'self'/u, `${url} 的脚本前面没有内容安全策略`);
			const code = children[0]?.type === 'text' ? children[0].value : '';
			const hash = createHash('sha256').update(code).digest('base64');
			assert.ok(properties.src || policy.includes(`'sha256-${hash}'`), `${url} 的内联脚本会被拦下`);
		}
		if (Array.isArray(properties.className)) {
			const names = properties.className;
			prose ||= names.includes('prose');
			math ||= names.includes('md-math') || names.includes('md-math-inline');
		}
		if (
			tagName === 'link' &&
			Array.isArray(properties.rel) &&
			properties.rel.includes('stylesheet')
		)
			styles.push(read(String(properties.href)));
		// 内联脚本只允许结构化数据与首帧前必须跑完的那一段（data-early，见 layouts/Page.astro）。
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
			if (tagName === 'script') scripts.push(read(properties.src));
		}
		if (typeof properties.srcSet === 'string') {
			for (const candidate of properties.srcSet.split(',')) {
				const path = candidate.trim().split(/\s+/u)[0];
				assert.ok(path?.startsWith(urls.media) && existsSync(builtFile(path)), candidate);
			}
		}
	});
	// 不统计时，页面里既没有上报的脚本，也没有上报的地址。
	assert.equal(html.includes('data-visit='), Boolean(data.visits), url);
	assert.equal(
		scripts.some((script) => script.includes('globalPrivacyControl')),
		Boolean(data.visits),
		`${url} 的上报脚本与设置不符`,
	);
	for (const match of html.matchAll(/<style\b[^>]*>(.*?)<\/style>/gsu)) styles.push(match[1] ?? '');
	// 换页过渡的开关排到样式表后面，过渡就会时有时无，肉眼很难发现。
	const opened = html.indexOf('@view-transition');
	assert.ok(
		opened > 0 && opened < html.indexOf('rel="stylesheet"'),
		`${url} 的换页过渡开关没有排在样式表之前`,
	);
	// 少了引擎自己的样式，换行标记不起作用，接管过的段落会断错行。
	if (prose)
		assert.ok(
			styles.some((style) => style.includes('.pz-set')),
			`${url} 缺少排版引擎的样式`,
		);
	const mathStyles = styles.filter((style) => /KaTeX_|\.katex-html/u.test(style));
	assert.equal(mathStyles.length, math ? 1 : 0, `${url} 的公式样式与正文不匹配`);
	for (const style of mathStyles) {
		assert.match(style, /\.katex-html/u, url);
		assert.match(style, /KaTeX_Main/u, url);
		assert.doesNotMatch(style, /data:/iu, url);
		for (const [, path] of style.matchAll(/url\(["']?([^"')]+)["']?\)/gu))
			assert.ok(path?.startsWith('/') && existsSync(builtFile(path)), path);
	}
	const css = read(urls.fontStyle(url));
	assert.ok(css.includes('ascent-override'), url);
	for (const family of ['Baka Serif', 'Baka Serif Bold', 'Baka Serif Black', 'Baka Fraunces'])
		assert.ok(css.includes(`font-family: "${family}";`), `${url} 缺少 ${family}`);
	assert.match(html, /<link rel="preload" as="font"/u, url);
	for (const [, path] of css.matchAll(/url\("([^"]+)"\)/gu))
		assert.ok(path && existsSync(builtFile(path)), path);
}
for (const { from, to } of data.redirects) {
	assert.ok(read(from).includes(`href="${absolute(to, data.origin)}"`), from);
	assert.ok(read(urls.redirects).includes(`${from} ${to} 301`), from);
}
assert.equal(parseXml(urls.rss).rss.channel.item?.length ?? 0, data.posts.length);
assert.equal(JSON.parse(read(urls.jsonFeed)).items.length, data.posts.length);
const sitemap = parseXml(urls.sitemap);
assert.equal(
	sitemap.urlset.url.length,
	data.routes.filter((route) => !route.noindex && !route.post?.canonicalUrl).length,
);
assert.ok(read(urls.robots).includes(absolute(urls.sitemap, data.origin)));
assert.equal(JSON.parse(read(urls.manifest)).name, data.site.title);
assert.ok(existsSync(join(dist, 'pagefind', 'pagefind.js')));
for (const url of [urls.linkCard(), ...data.posts.map(({ slug }) => urls.linkCard(slug))]) {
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
	`已检查 ${paths.length} 个页面、${data.redirects.length} 个跳转和两份订阅，产物字节数：`,
	sizes,
);
