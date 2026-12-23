import type { ExportSnapshot } from '@bakablog/contract';
import { readBody } from '@bakablog/markdown/reading';
import {
	createRenderer,
	excerpt,
	type PostCard,
	type RenderContext,
	type RenderOptions,
} from '@bakablog/markdown/render';
import { visit } from 'unist-util-visit';
import { dateParts, fullDate } from './dates.ts';
import { type ImageRecord, imageLibrary } from './images.ts';
import { placePictures } from './pictures.ts';
import { urls } from './urls.ts';

function published<T extends { publishedAt: string | null; id: string }>(entry: T) {
	if (!entry.publishedAt) throw new Error(`快照缺少发布时间：${entry.id}`);
	return entry.publishedAt;
}

export async function prepareContent(
	snapshot: ExportSnapshot,
	records: ImageRecord[],
	origin: string,
	avatars: ReadonlyMap<string, string> = new Map(),
	themes?: RenderOptions['themes'],
) {
	const { site } = snapshot;
	const library = imageLibrary(records);
	const cover = (ref: typeof site.author.avatar) => ref && library.image(ref);
	const articles = snapshot.posts.map((entry) => {
		const { id, slug, title, category, updatedAt, contentUpdatedAt, canonicalUrl } = entry;
		const publishedAt = published(entry);
		const date = dateParts(publishedAt, site.timezone);
		const dateText = fullDate(date);
		const revised = fullDate(dateParts(contentUpdatedAt, site.timezone));
		return {
			id,
			slug,
			title,
			category,
			publishedAt,
			date,
			dateText,
			/** 发布之后又改过内容的日期；当天改的不算。 */
			revisedText: contentUpdatedAt > publishedAt && revised !== dateText ? revised : null,
			updatedAt,
			contentUpdatedAt,
			canonicalUrl,
			commentsEnabled: site.commentsEnabled && entry.commentsEnabled,
			tags: [...new Set(entry.tags)],
			summary: entry.summary || excerpt(entry.body, 140),
			url: urls.post(slug),
			cover: cover(entry.cover),
			...readBody(entry.body).stats,
		};
	});
	const cards = new Map<string, PostCard>(articles.map((item) => [item.slug, item]));
	/** 正在渲染的这一篇里，指向媒体库却查不到的地址。 */
	const missing = new Set<string>();
	function find(path: string) {
		const asset = library.find(path);
		if (!asset) missing.add(path);
		return asset;
	}
	const context: RenderContext = {
		media: library.media,
		posts: cards,
		siteHost: new URL(origin).host,
		resolveImage(path) {
			const asset = find(path);
			return (
				asset && {
					...asset,
					full: asset.src,
					// 正文栏最宽 45rem；认得 auto 的浏览器按实际显示的宽度挑。
					sizes: 'auto, (min-width: 48rem) 45rem, 100vw',
					sources: asset.variants.map(({ width, webp }) => ({ width, src: webp })),
				}
			);
		},
	};
	const renderer = createRenderer({
		themes,
		transform(tree) {
			visit(tree, 'element', ({ tagName, properties }) => {
				const { href } = properties;
				if (tagName !== 'a' || typeof href !== 'string' || !href.startsWith(urls.media)) return;
				properties.href = find(href.split(/[?#]/, 1)[0] ?? href)?.src;
			});
			placePictures(tree, library.bySrc);
		},
	});
	async function render(name: string, body: string) {
		missing.clear();
		const result = await renderer.render(body, context);
		if (missing.size)
			console.warn(
				`${name}引用的文件不在媒体库里，图片改显示替代文字，链接去掉地址：${[...missing].join('、')}`,
			);
		return result;
	}
	const posts = [];
	for (const [index, item] of articles.entries()) {
		const entry = snapshot.posts[index];
		if (!entry) throw new Error('文章索引不一致');
		posts.push({
			item,
			body: await render(`《${entry.title}》`, entry.body),
			previousSlugs: entry.previousSlugs,
			comments: entry.comments,
		});
	}
	return {
		origin,
		generatedAt: snapshot.generatedAt,
		submissions: snapshot.submissions,
		site: { ...site, author: { ...site.author, avatar: cover(site.author.avatar) } },
		posts,
		about: {
			body: await render('关于页', snapshot.about.body),
			description: excerpt(snapshot.about.body, 140),
			updatedAt: snapshot.about.updatedAt,
		},
		friends: snapshot.friends.map((friend) => ({
			...friend,
			avatar: avatars.get(friend.id) ?? null,
		})),
		guestbookComments: snapshot.guestbookComments,
	};
}

export type Content = Awaited<ReturnType<typeof prepareContent>>;
export type PostItem = Content['posts'][number]['item'];
