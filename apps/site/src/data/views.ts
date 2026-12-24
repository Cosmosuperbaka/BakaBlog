import {
	buildPath,
	floors,
	maxVisitSeconds,
	type PublicComment,
	routes as paths,
	type VisitPage,
} from '@bakablog/contract';
import type { Content, PostItem } from './render.ts';
import { absolute, urls } from './urls.ts';

function redirectsFor(entries: Content['posts']) {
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
	/** 内容最近一次改动的时间；说不上来的页面不写，免得每次构建都像刚改过。 */
	modified?: string;
	parent?: { url: string; title: string };
	post?: PostItem;
	noindex?: boolean;
	/** 访问统计里算哪一页；找不到的页面，地址要等打开时才知道。 */
	visit: Exclude<VisitPage, { kind: 'missing' }> | { kind: 'missing' };
}

export function createData(content: Content) {
	const { origin, site, about, submissions } = content;
	/** 投稿与上报访问的去处。CMS 只收约定的那个前台，别处构建出来的页面交了也会被拒，就不摆表单、不上报。 */
	const submitTo = submissions?.readerOrigin === origin ? submissions.origin : null;
	function discussion(enabled: boolean, comments: PublicComment[]) {
		return {
			enabled,
			endpoint: enabled && submitTo ? absolute(buildPath('commentSubmit'), submitTo) : null,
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
			site.friendApplyEnabled && submitTo ? absolute(buildPath('friendApply'), submitTo) : null,
	};
	/** 访问报到哪里，最多记多少秒；不统计时为 null，页面里不带上报的脚本。 */
	const visits =
		site.analytics && submitTo
			? {
					start: absolute(paths.visitStart.path, submitTo),
					progress: absolute(paths.visitProgress.path, submitTo),
					most: maxVisitSeconds,
				}
			: null;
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
	const latest = posts
		.map((item) => item.updatedAt)
		.toSorted((left, right) => Date.parse(right) - Date.parse(left))[0];
	const summary = site.description || site.subtitle || site.title;
	const sections = {
		posts: {
			url: urls.posts,
			visit: { kind: 'posts' },
			title: '文章',
			modified: latest,
			description: `全部文章 · ${summary}`,
		},
		friends: {
			url: urls.friends,
			visit: { kind: 'friends' },
			title: '友链',
			description: `常去串门的地方 · ${summary}`,
		},
		about: {
			url: urls.about,
			visit: { kind: 'about' },
			title: '关于',
			modified: about.updatedAt,
			description: about.description || `关于 ${site.title}`,
		},
	} satisfies Record<string, PageInfo>;
	const routes: PageInfo[] = [
		{
			url: urls.home,
			visit: { kind: 'home' },
			title: site.title,
			modified: latest,
			description: summary,
		},
		...Object.values(sections),
		...posts.map((item) => ({
			url: item.url,
			visit: { kind: 'post' as const, slug: item.slug },
			title: item.title,
			modified: item.updatedAt,
			description: item.summary || item.title,
			parent: sections.posts,
			post: item,
		})),
		{
			url: urls.search,
			visit: { kind: 'search' },
			title: '搜索',
			description: `在${site.title}里找文章`,
			noindex: true,
		},
		{
			url: urls.credits,
			visit: { kind: 'credits' },
			title: '致谢与开源许可',
			description: '这个博客用到的字体与开源软件，以及它们的许可。',
		},
		{
			url: urls.notFound,
			visit: { kind: 'missing' },
			title: '页面不存在',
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
		visits,
		about,
		guestbook,
		redirects: redirectsFor(entries),
		routes,
		pageInfo,
	};
}

export type SiteData = ReturnType<typeof createData>;
export type Discussion = SiteData['guestbook'];
/** 上报脚本要知道的，写在页面的 body 上。 */
export type VisitTarget = NonNullable<SiteData['visits']> & { page: PageInfo['visit'] };
export type PostView = ReturnType<SiteData['post']>;
