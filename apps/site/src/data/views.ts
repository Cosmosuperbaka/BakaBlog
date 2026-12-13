import {
	buildPath,
	type Channel,
	channelNotes,
	channelSchema,
	type PublicComment,
} from '@bakablog/contract';
import type { Content, PostItem } from './render.ts';
import { absolute, urls } from './urls.ts';

export function floors(comments: PublicComment[]) {
	const ordered = comments.toSorted(
		(left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt),
	);
	const replies = Map.groupBy(ordered, (item) => item.parentId);
	return (replies.get(null) ?? []).map((item, index) => ({
		...item,
		floor: index + 1,
		replies: replies.get(item.id) ?? [],
	}));
}

function byDate(left: { publishedAt: string }, right: { publishedAt: string }) {
	return Date.parse(right.publishedAt) - Date.parse(left.publishedAt);
}

function bySort(left: { sort: number }, right: { sort: number }) {
	return left.sort - right.sort;
}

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

function relatedPosts(current: PostItem, posts: PostItem[]) {
	function score(other: PostItem) {
		const sameSeries = current.series && current.series.name === other.series?.name;
		const shared = other.tags.filter((tag) => current.tags.includes(tag)).length;
		return (sameSeries ? 5 : 0) + shared * 2 + Number(other.channel === current.channel);
	}
	return posts
		.filter((item) => item.id !== current.id)
		.map((item) => ({ item, score: score(item) }))
		.filter(({ score }) => score > 0)
		.sort((left, right) => right.score - left.score)
		.slice(0, 3)
		.map(({ item }) => item);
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
	const { origin, site, generatedAt } = content;
	const endpoint = publicCms ? absolute(buildPath('commentSubmit'), publicCms) : null;
	function discussion(enabled: boolean, comments: PublicComment[]) {
		return {
			enabled,
			canSubmit: enabled && !!endpoint,
			endpoint: enabled ? endpoint : null,
			floors: floors(comments),
		};
	}
	const guestbook = discussion(
		site.commentsEnabled && site.guestbookEnabled,
		content.guestbookComments,
	);
	const entries = content.posts.toSorted((left, right) => byDate(left.item, right.item));
	const posts = entries.map(({ item }) => item);
	const pinned = posts.filter((post) => post.pinned);
	const channels = channelSchema.options.map((key) => ({
		key,
		title: channelNotes[key].name,
		url: urls.channel(key),
		posts: posts.filter((item) => item.channel === key),
	}));
	const tags = [...new Set(posts.flatMap((post) => post.tags))]
		.map((name) => {
			const items = posts.filter((post) => post.tags.includes(name));
			return { name, url: urls.tag(name), count: items.length, posts: items };
		})
		.sort(
			(left, right) => right.count - left.count || left.name.localeCompare(right.name, 'zh-CN'),
		);
	const series = Array.from(
		Map.groupBy(
			posts.filter((post) => post.series),
			(post) => post.series?.name ?? '',
		),
		([name, items]) => ({
			name,
			url: urls.collection(name),
			count: items.length,
			posts: items.sort((left, right) => (left.series?.order ?? 0) - (right.series?.order ?? 0)),
		}),
	);
	const archive = Array.from(
		Map.groupBy(posts, (post) => post.year),
		([year, items]) => ({
			year,
			count: items.length,
			months: Array.from(
				Map.groupBy(items, (item) => item.flower.month),
				([month, posts]) => ({ month, posts, count: posts.length }),
			),
		}),
	);
	const first = posts.at(-1);
	const stats = {
		postCount: posts.length,
		words: posts.reduce((sum, post) => sum + post.words, 0),
		startedAt: first?.publishedAt ?? null,
		years: Array.from(
			{ length: posts[0] && first ? posts[0].year - first.year + 1 : 0 },
			(_, offset) => {
				const year = (first?.year ?? 0) + offset;
				const record = archive.find((item) => item.year === year);
				return {
					year,
					count: record?.count ?? 0,
					months: Array.from(
						{ length: 12 },
						(_, index) => record?.months.find((item) => item.month === index + 1)?.count ?? 0,
					),
				};
			},
		),
	};
	function post(slug: string) {
		const index = entries.findIndex(({ item }) => item.slug === slug);
		const entry = entries[index];
		if (!entry) throw new Error(`不存在的文章：${slug}`);
		const { item, body, comments } = entry;
		const collection = series.find((group) => group.name === item.series?.name);
		const position = collection?.posts.indexOf(item) ?? -1;
		return {
			...item,
			body,
			previous: posts[index + 1] ?? null,
			next: posts[index - 1] ?? null,
			seriesPrevious: collection?.posts[position - 1] ?? null,
			seriesNext: collection?.posts[position + 1] ?? null,
			related: relatedPosts(item, posts),
			discussion: discussion(item.commentsEnabled, comments),
		};
	}
	const notes = content.notes.toSorted(byDate);
	const albums = content.albums.toSorted(byDate);
	const projects = content.projects.toSorted(bySort);
	const friends = content.friends.toSorted(bySort);
	const pages = content.pages.toSorted(bySort);
	const redirects = redirectsFor(entries);
	const routes: PageInfo[] = [];
	function add(
		url: string,
		title: string,
		modified: string,
		description = '',
		parent?: PageInfo,
		post?: PostItem,
	) {
		const info: PageInfo = {
			url,
			title,
			modified,
			description: description || `${title} · ${site.description || site.title}`,
			parent,
			post,
		};
		routes.push(info);
		return info;
	}
	function latest(items: { updatedAt: string }[]) {
		return (
			items.reduce(
				(time, item) =>
					!time || Date.parse(item.updatedAt) > Date.parse(time) ? item.updatedAt : time,
				'',
			) || generatedAt
		);
	}
	const home = add(
		urls.home,
		site.title,
		latest(posts),
		site.description || site.subtitle || site.title,
	);
	const nav = [home];
	for (const channel of channels) {
		const section = add(channel.url, channel.title, latest(channel.posts));
		nav.push(section);
		for (const item of channel.posts)
			add(item.url, item.title, item.updatedAt, item.summary, section, item);
	}
	nav.push(add(urls.notes, '短记', latest(notes)));
	const albumIndex = add(urls.albums, '相册', latest(albums));
	nav.push(albumIndex);
	for (const album of albums)
		add(album.url, album.title, album.updatedAt, album.description, albumIndex);
	nav.push(add(urls.projects, '作品', generatedAt));
	const tagIndex = add(urls.tags, '标签', latest(posts));
	for (const tag of tags) add(tag.url, tag.name, latest(tag.posts), '', tagIndex);
	const seriesIndex = add(urls.series, '系列', latest(posts));
	for (const group of series) add(group.url, group.name, latest(group.posts), '', seriesIndex);
	nav.push(
		add(urls.archive, '归档', latest(posts)),
		add(urls.friends, '友链', generatedAt),
		add(urls.guestbook, '留言板', generatedAt),
	);
	for (const page of pages) {
		const info = add(page.url, page.title, page.updatedAt, page.description);
		if (page.showInNav) nav.push(info);
	}
	const search = add(urls.search, '搜索', latest(posts));
	search.noindex = true;
	nav.push(search);
	add(
		urls.credits,
		'致谢与开源许可',
		generatedAt,
		'这座庭院用到的字体与开源软件，以及它们的许可。',
	);
	add(urls.notFound, '页面不存在', generatedAt).noindex = true;
	const infoByUrl = new Map(routes.map((route) => [route.url, route]));
	function pageInfo(path: string) {
		const info = infoByUrl.get(path);
		if (!info) throw new Error(`未登记的页面：${path}`);
		return info;
	}
	function feed(channel?: Channel) {
		return entries.filter(({ item }) => !channel || item.channel === channel);
	}
	return {
		site,
		origin,
		nav,
		posts,
		pinned,
		post,
		channels,
		tags,
		series,
		archive,
		stats,
		notes,
		albums,
		projects,
		friends,
		pages,
		guestbook,
		redirects,
		routes,
		pageInfo,
		feed,
	};
}

export type SiteData = ReturnType<typeof createData>;
export type Discussion = SiteData['guestbook'];
