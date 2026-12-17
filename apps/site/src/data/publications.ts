import { type Channel, channelNotes, channelSchema } from '@bakablog/contract';
import type { RenderResult } from '@bakablog/markdown/render';
import { fromHtml } from 'hast-util-from-html';
import { toHtml } from 'hast-util-to-html';
import { visit } from 'unist-util-visit';
import { absolute, urls } from './urls.ts';
import type { SiteData } from './views.ts';

function xml(value: string) {
	return value
		.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');
}

function fullText({ html, mermaidSources }: RenderResult, base: string) {
	const tree = fromHtml(html, { fragment: true });
	let diagram = 0;
	visit(tree, 'element', (node) => {
		const props = node.properties;
		if (
			node.tagName === 'figure' &&
			Array.isArray(props.className) &&
			props.className.includes('md-mermaid')
		) {
			delete props.dataError;
			node.children = [
				{
					type: 'element',
					tagName: 'pre',
					properties: { className: ['md-mermaid-source'] },
					children: [{ type: 'text', value: mermaidSources[diagram++] ?? '' }],
				},
			];
		}
		for (const key of ['src', 'href', 'dataFull']) {
			const value = props[key];
			if (typeof value === 'string') props[key] = absolute(value, base);
		}
		if (typeof props.srcSet === 'string')
			props.srcSet = props.srcSet.replace(/(?:^|,\s*)(\S+)/gu, (match, path) =>
				match.replace(path, absolute(path, base)),
			);
	});
	return toHtml(tree);
}

export function subscription(data: SiteData, channel?: Channel) {
	const { site, origin } = data;
	const title = channel ? `${channelNotes[channel].name} · ${site.title}` : site.title;
	const home = absolute(channel ? urls.channel(channel) : urls.home, origin);
	const items = data.feed(channel).map(({ item, body }) => {
		const url = absolute(item.url, origin);
		return {
			id: `urn:bakablog:post:${encodeURIComponent(item.id)}`,
			url,
			title: item.title,
			summary: item.summary,
			date_published: item.publishedAt,
			date_modified: item.contentUpdatedAt,
			tags: item.tags,
			content_html: fullText(body, url),
		};
	});
	const json = {
		version: 'https://jsonfeed.org/version/1.1',
		title,
		description: site.description,
		language: 'zh-CN',
		home_page_url: home,
		feed_url: absolute(urls.feed('json', channel), origin),
		authors: [{ name: site.author.name }],
		items,
	};
	const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>${xml(title)}</title><link>${xml(home)}</link><description>${xml(site.description || title)}</description><language>zh-CN</language>
<atom:link href="${xml(absolute(urls.feed('rss', channel), origin))}" rel="self" type="application/rss+xml"/>
${items.map((item) => `<item><title>${xml(item.title)}</title><link>${xml(item.url)}</link><guid isPermaLink="false">${xml(item.id)}</guid><pubDate>${new Date(item.date_published).toUTCString()}</pubDate><description>${xml(item.summary)}</description><content:encoded>${xml(item.content_html)}</content:encoded>${item.tags.map((tag) => `<category>${xml(tag)}</category>`).join('')}</item>`).join('\n')}
</channel></rss>`;
	return { rss, json };
}

export function publications(data: SiteData) {
	const { site, origin, redirects, routes } = data;
	const files = new Map<string, string>();
	for (const channel of [undefined, ...channelSchema.options]) {
		const { rss, json } = subscription(data, channel);
		files.set(urls.feed('rss', channel), rss);
		files.set(urls.feed('json', channel), JSON.stringify(json));
	}
	const entries = routes
		.filter((page) => !page.noindex && !page.post?.canonicalUrl)
		.map(
			(page) =>
				`<url><loc>${xml(absolute(page.url, origin))}</loc><lastmod>${page.modified}</lastmod></url>`,
		);
	files.set(
		urls.sitemap,
		`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>`,
	);
	files.set(urls.robots, `User-agent: *\nAllow: /\nSitemap: ${absolute(urls.sitemap, origin)}\n`);
	files.set(urls.redirects, redirects.map(({ from, to }) => `${from} ${to} 301!\n`).join(''));
	files.set(
		urls.manifest,
		JSON.stringify({
			name: site.title,
			short_name: site.title,
			description: site.description,
			lang: 'zh-CN',
			start_url: urls.home,
			display: 'minimal-ui',
			icons: [{ src: urls.icon, sizes: '192x192', type: 'image/png' }],
		}),
	);
	return files;
}
