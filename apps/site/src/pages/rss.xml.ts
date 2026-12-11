import { getCollection } from 'astro:content';
import rss from '@astrojs/rss';
import type { APIRoute } from 'astro';
import { channels, postPath, posts, publishedAt } from '../lib/posts.ts';
import { site } from '../lib/snapshot.ts';

export const GET: APIRoute = async (context) => {
	if (!context.site) throw new Error('生成 RSS 需要配置站点地址');
	const base = context.site;
	const rendered = new Map(
		(await getCollection('posts')).map((entry) => [entry.id, entry.rendered?.html ?? '']),
	);
	// 订阅器在站外渲染正文，站内相对地址要补成绝对地址。
	const absolute = (html: string) =>
		html.replace(/(src|href)="\/(?!\/)/g, (_, attribute: string) => `${attribute}="${base.href}`);

	return rss({
		title: site.title,
		description: site.description,
		site: base,
		customData: '<language>zh-CN</language>',
		items: posts.slice(0, 30).map((post) => ({
			title: post.title,
			description: post.summary,
			link: postPath(post),
			pubDate: new Date(publishedAt(post)),
			categories: [channels[post.channel].name, ...post.tags],
			author: site.author.name,
			content: absolute(rendered.get(post.slug) ?? ''),
		})),
	});
};
