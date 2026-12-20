import type { Media, PostSummary } from '@bakablog/contract';
import type { MediaInfo, PostCard } from '@bakablog/markdown/render';
import { api } from './app.ts';
import { mediaIndex } from './media-index.svelte.ts';

/**
 * 编辑器预览与发布前检查要用的站内现状：全部媒体的尺寸、全部文章的卡片。
 * 一个页面会话里只拉一次，各个正文编辑区共用；上传了新图就地补进去，不必重拉。
 */
class SiteIndex {
	/** 按路径查图片尺寸；媒体列表本身由 mediaIndex 统一维护。 */
	media = $derived<ReadonlyMap<string, MediaInfo>>(
		new Map(mediaIndex.items.map((item) => [item.path, size(item)])),
	);
	posts = $state.raw<ReadonlyMap<string, PostCard>>(new Map());
	/** 用过的标签，按用得多少排，给标签输入做提示。 */
	tags = $state.raw<string[]>([]);
	ready = $state(false);
	private loading: Promise<void> | null = null;

	get mediaPaths(): ReadonlySet<string> {
		return new Set(this.media.keys());
	}
	get postSlugs(): ReadonlySet<string> {
		return new Set(this.posts.keys());
	}

	load() {
		this.loading ??= Promise.all([
			mediaIndex.load().then((ok) => {
				if (!ok) throw new Error('媒体列表读取失败');
			}),
			readAll((offset) => api.postList({ limit: 100, offset })),
		]).then(
			([, posts]) => {
				this.posts = new Map(posts.map((item) => [item.slug, card(item)]));
				const counts = new Map<string, number>();
				for (const tag of posts.flatMap((item) => item.tags))
					counts.set(tag, (counts.get(tag) ?? 0) + 1);
				this.tags = [...counts].sort((a, b) => b[1] - a[1]).map(([tag]) => tag);
				this.ready = true;
			},
			() => {
				// 拉不到只影响预览里的图片尺寸与文章卡片，下次打开编辑区再试。
				this.loading = null;
			},
		);
		return this.loading;
	}
}

async function readAll<Item>(read: (offset: number) => Promise<{ items: Item[]; total: number }>) {
	const items: Item[] = [];
	for (let offset = 0; ; offset += 100) {
		const page = await read(offset);
		items.push(...page.items);
		if (page.items.length === 0 || items.length >= page.total) return items;
	}
}

const size = (item: Media): MediaInfo => ({ width: item.width, height: item.height });

function card(item: PostSummary): PostCard {
	const date = item.publishedAt ?? item.createdAt;
	const local = new Date(date);
	return {
		title: item.title,
		summary: item.summary,
		category: item.category,
		publishedAt: date,
		// 与前台文章卡片的日期写法一致。
		dateText: `${local.getFullYear()} 年 ${local.getMonth() + 1} 月 ${local.getDate()} 日`,
	};
}

export const siteIndex = new SiteIndex();
