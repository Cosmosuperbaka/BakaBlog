import type { Media, PostSummary } from '@bakablog/contract';
import type { MediaInfo, PostCard } from '@bakablog/markdown/render';
import { api } from './app.ts';
import { mediaIndex } from './media-index.svelte.ts';

/**
 * 编辑器预览与发布前检查要用的站内现状：全部媒体的尺寸、全部文章的卡片与能链接到的地址。
 * 每次打开正文编辑区都重读一遍：刚写的、改了地址的、Agent 在别处发的文章，马上就能链接到。
 * 重读期间照用上一次的结果；上传了新图就地补进去，不必重拉。
 */
class SiteIndex {
	/** 按路径查图片尺寸；媒体列表本身由 mediaIndex 统一维护。 */
	media = $derived<ReadonlyMap<string, MediaInfo>>(
		new Map(mediaIndex.items.map((item) => [item.path, size(item)])),
	);
	mediaPaths = $derived<ReadonlySet<string>>(new Set(this.media.keys()));
	private items = $state.raw<PostSummary[]>([]);
	posts = $derived<ReadonlyMap<string, PostCard>>(
		new Map(this.items.map((item) => [item.slug, card(item)])),
	);
	/** 链接过去读者打得开的地址：已发布的文章，加上会自动跳转的旧地址。与服务端的检查同一个范围。 */
	postSlugs = $derived<ReadonlySet<string>>(
		new Set(
			this.items
				.filter((item) => item.status === 'published')
				.flatMap((item) => [item.slug, ...item.previousSlugs]),
		),
	);
	/** 用过的标签，按用得多少排，给标签输入做提示。 */
	tags = $derived(byUse(this.items.flatMap((item) => item.tags)));
	/** 至少成功读过一次。 */
	ready = $state(false);
	private loading: Promise<void> | null = null;

	load() {
		this.loading ??= Promise.all([
			mediaIndex.load(),
			readAll((offset) => api.postList({ limit: 100, offset })),
		])
			.then(
				([media, posts]) => {
					this.items = posts;
					this.ready ||= media;
				},
				// 读不到只影响预览里的文章卡片与链接检查，下次打开编辑区再试。
				() => {},
			)
			.finally(() => {
				this.loading = null;
			});
		return this.loading;
	}
}

function byUse(tags: string[]) {
	const counts = new Map<string, number>();
	for (const tag of tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
	return [...counts].sort((a, b) => b[1] - a[1]).map(([tag]) => tag);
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
