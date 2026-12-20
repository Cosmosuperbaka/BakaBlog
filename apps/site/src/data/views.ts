import { buildPath, floors, type PublicComment } from '@bakablog/contract';
import type { Content, PostItem } from './render.ts';
import { absolute, urls } from './urls.ts';

export function redirectsFor(entries: Content['posts']) {
	const occupied = new Set(entries.map(({ item }) => item.slug));
	const redirects = [];
	for (const { item, previousSlugs } of entries) {
		for (const slug of previousSlugs) {
			if (occupied.has(slug)) continue;
			occupied.add(slug);
			redirects.push({ slug, from: urls.post(slug), to: item.url, title: item.title });
		}
	}
	return redirects;
}

export interface PageInfo {
	url: string;
	title: string;
	description: string;
	modified: string;
	parent?: { url: string; title: string };
	post?: PostItem;
	noindex?: boolean;
}

export function createData(content: Content, publicCms?: string) {
	const { origin, site, generatedAt, about } = content;
	function discussion(enabled: boolean, comments: PublicComment[]) {
		return {
			enabled,
			endpoint: enabled && publicCms ? absolute(buildPath('commentSubmit'), publicCms) : null,
			floors: floors(comments),
		};
	}
	const guestbook = discussion(
		site.commentsEnabled && site.guestbookEnabled,
		content.guestbookComments,
	);
	const friendApply = {
		enabled: site.friendApplyEnabled,
		endpoint:
			site.friendApplyEnabled && publicCms ? absolute(buildPath('friendApply'), publicCms) : null,
	};
	const entries = content.posts.toSorted(
		(left, right) => Date.parse(right.item.publishedAt) - Date.parse(left.item.publishedAt),
	);
	const posts = entries.map(({ item }) => item);
	const archive = Array.from(
		Map.groupBy(posts, (post) => post.date.year),
		([year, items]) => ({
			year,
			months: Array.from(
				Map.groupBy(items, (item) => item.date.month),
				([month, posts]) => ({ month, posts }),
			),
		}),
	);
	function post(slug: string) {
		const index = entries.findIndex(({ item }) => item.slug === slug);
		const entry = entries[index];
		if (!entry) throw new Error(`不存在的文章：${slug}`);
		return {
			...entry.item,
			body: entry.body,
			previous: posts[index + 1] ?? null,
			next: posts[index - 1] ?? null,
			discussion: discussion(entry.item.commentsEnabled, entry.comments),
		};
	}
	const friends = content.friends.toSorted((left, right) => left.sort - right.sort);
	const latest =
		posts
			.map((item) => item.updatedAt)
			.toSorted((left, right) => Date.parse(right) - Date.parse(left))[0] ?? generatedAt;
	const summary = site.description || site.subtitle || site.title;
	const sections = {
		posts: {
			url: urls.posts,
			title: '文章',
			modified: latest,
			description: `全部文章 · ${summary}`,
		},
		friends: {
			url: urls.friends,
			title: '友链',
			modified: generatedAt,
			description: `常去串门的地方 · ${summary}`,
		},
		about: {
			url: urls.about,
			title: '关于',
			modified: about.updatedAt,
			description: about.description || `关于 ${site.title}`,
		},
	};
	const routes: PageInfo[] = [
		{ url: urls.home, title: site.title, modified: latest, description: summary },
		...Object.values(sections),
		...posts.map((item) => ({
			url: item.url,
			title: item.title,
			modified: item.updatedAt,
			description: item.summary || item.title,
			parent: sections.posts,
			post: item,
		})),
		{
			url: urls.search,
			title: '搜索',
			modified: latest,
			description: `在${site.title}里找文章`,
			noindex: true,
		},
		{
			url: urls.credits,
			title: '致谢与开源许可',
			modified: generatedAt,
			description: '这个博客用到的字体与开源软件，以及它们的许可。',
		},
		{
			url: urls.notFound,
			title: '页面不存在',
			modified: generatedAt,
			description: '这个地址没有内容。',
			noindex: true,
		},
	];
	const infoByUrl = new Map(routes.map((route) => [route.url, route]));
	function pageInfo(path: string) {
		const info = infoByUrl.get(path);
		if (!info) throw new Error(`未登记的页面：${path}`);
		return info;
	}
	return {
		site,
		origin,
		nav: Object.values(sections),
		entries,
		posts,
		post,
		archive,
		friends,
		friendApply,
		about,
		guestbook,
		redirects: redirectsFor(entries),
		routes,
		pageInfo,
	};
}

export type SiteData = ReturnType<typeof createData>;
export type Discussion = SiteData['guestbook'];
export type PostView = ReturnType<SiteData['post']>;
