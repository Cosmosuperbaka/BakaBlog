import type { Channel, Post } from '@bakablog/contract';
import { snapshot } from './snapshot.ts';

export const channels: Record<Channel, { name: string; path: string; intro: string }> = {
	life: { name: '生活', path: '/life/', intro: '日子里值得记下来的事。' },
	tech: { name: '技术', path: '/tech/', intro: '写代码时学到的、踩过的。' },
};

/** 全部文章，按发布时间倒序。发布时间在已发布内容上一定存在。 */
export const posts: Post[] = [...snapshot.posts].sort((a, b) =>
	publishedAt(b).localeCompare(publishedAt(a)),
);

export function publishedAt(post: Post): string {
	if (!post.publishedAt) throw new Error(`已发布的文章 ${post.slug} 缺少发布时间`);
	return post.publishedAt;
}

export const postPath = (post: Pick<Post, 'slug'>) => `/posts/${post.slug}/`;
export const tagPath = (tag: string) => `/tags/${encodeURIComponent(tag)}/`;
export const seriesPath = (name: string) => `/series/${encodeURIComponent(name)}/`;

export function byChannel(channel: Channel): Post[] {
	return posts.filter((post) => post.channel === channel);
}

/** 标签及其文章数，按数量降序。 */
export function tagCounts(): { tag: string; count: number }[] {
	const counts = new Map<string, number>();
	for (const post of posts) {
		for (const tag of post.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
	}
	return [...counts]
		.map(([tag, count]) => ({ tag, count }))
		.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-CN'));
}

/** 同一系列的文章，按系列内次序升序。 */
export function seriesPosts(name: string): Post[] {
	return posts
		.filter((post) => post.series?.name === name)
		.sort((a, b) => (a.series?.order ?? 0) - (b.series?.order ?? 0));
}

export function seriesNames(): string[] {
	return [...new Set(posts.flatMap((post) => (post.series ? [post.series.name] : [])))];
}

/** 按年份分组，年份倒序。 */
export function groupByYear(list: Post[]): { year: number; posts: Post[] }[] {
	const groups = new Map<number, Post[]>();
	for (const post of list) {
		const year = new Date(publishedAt(post)).getFullYear();
		groups.set(year, [...(groups.get(year) ?? []), post]);
	}
	return [...groups].map(([year, posts]) => ({ year, posts })).sort((a, b) => b.year - a.year);
}

/** 同栏目里时间上相邻的两篇。 */
export function neighbours(post: Post): { newer: Post | undefined; older: Post | undefined } {
	const list = byChannel(post.channel);
	const index = list.findIndex((item) => item.id === post.id);
	return { newer: list[index - 1], older: list[index + 1] };
}

/** 估算阅读分钟数：汉字按每分钟 400 字，西文按每分钟 220 词。 */
export function readingMinutes(body: string): number {
	const text = body.replace(/```[\s\S]*?```/g, ' ');
	const han = text.match(/\p{Script=Han}/gu)?.length ?? 0;
	const words = text.replace(/\p{Script=Han}/gu, ' ').match(/[A-Za-z0-9]+/g)?.length ?? 0;
	return Math.max(1, Math.round(han / 400 + words / 220));
}
