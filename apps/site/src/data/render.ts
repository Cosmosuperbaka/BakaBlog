import type { ExportSnapshot } from '@bakablog/contract';
import {
	createRenderer,
	excerpt,
	type PostCard,
	type RenderContext,
	type RenderOptions,
} from '@bakablog/markdown/render';
import { measureText } from '@bakablog/markdown/stats';
import { SKIP, visit } from 'unist-util-visit';
import { type ImageRecord, imageLibrary, srcset } from './images.ts';
import { urls } from './urls.ts';

function published<T extends { publishedAt: string | null; id: string }>(entry: T) {
	if (!entry.publishedAt) throw new Error(`快照缺少发布时间：${entry.id}`);
	return entry.publishedAt;
}

export async function prepareContent(
	snapshot: ExportSnapshot,
	records: ImageRecord[],
	origin: string,
	themes?: RenderOptions['themes'],
) {
	const { site } = snapshot;
	const library = imageLibrary(records);
	const cover = (ref: typeof site.author.avatar) => ref && library.image(ref);
	const dates = new Intl.DateTimeFormat('zh-CN', { timeZone: site.timezone, dateStyle: 'long' });
	const calendar = new Intl.DateTimeFormat('en-US', {
		timeZone: site.timezone,
		year: 'numeric',
		month: 'numeric',
	});
	const articles = snapshot.posts.map((entry) => {
		const {
			id,
			slug,
			title,
			channel,
			series,
			pinned,
			commentsEnabled,
			updatedAt,
			contentUpdatedAt,
			canonicalUrl,
		} = entry;
		const publishedAt = published(entry);
		const date = new Date(publishedAt);
		const parts = calendar.formatToParts(date);
		const year = Number(parts.find((part) => part.type === 'year')?.value);
		const month = Number(parts.find((part) => part.type === 'month')?.value);
		return {
			id,
			slug,
			title,
			channel,
			series,
			pinned,
			publishedAt,
			year,
			dateText: dates.format(date),
			updatedAt,
			contentUpdatedAt,
			canonicalUrl,
			commentsEnabled: site.commentsEnabled && commentsEnabled,
			tags: [...new Set(entry.tags)],
			flower: { month, seed: title },
			summary: entry.summary || excerpt(entry.body, 140),
			url: urls.post(slug),
			cover: cover(entry.cover),
			...measureText(entry.body),
		};
	});
	const cards = new Map<string, PostCard>(articles.map((item) => [item.slug, item]));
	const context: RenderContext = {
		media: library.media,
		posts: cards,
		siteHost: new URL(origin).host,
		resolveImage(path) {
			const asset = library.resolve(path);
			return {
				...asset,
				full: asset.src,
				sources: asset.variants.map(({ width, webp }) => ({ width, src: webp })),
			};
		},
	};
	const renderer = createRenderer({
		themes,
		transform(tree) {
			visit(tree, 'element', (node, index, parent) => {
				const { href, src } = node.properties;
				if (node.tagName === 'a' && typeof href === 'string' && href.startsWith(urls.media)) {
					const path = href.split(/[?#]/, 1)[0] ?? href;
					node.properties.href = library.resolve(
						library.media.has(path) ? path : decodeURI(path),
					).src;
				}
				if (node.tagName !== 'img' || !parent || index === undefined) return;
				const asset = library.bySrc.get(String(src));
				if (!asset) {
					parent.children[index] = { type: 'text', value: String(node.properties.alt ?? '') };
					return SKIP;
				}
				parent.children[index] = {
					type: 'element',
					tagName: 'picture',
					properties: {},
					children: [
						{
							type: 'element',
							tagName: 'source',
							properties: { type: 'image/avif', srcSet: srcset(asset, 'avif') },
							children: [],
						},
						node,
					],
				};
				return SKIP;
			});
		},
	});
	const render = (body: string) => renderer.render(body, context);
	const posts = [];
	for (const [index, item] of articles.entries()) {
		const entry = snapshot.posts[index];
		if (!entry) throw new Error('文章索引不一致');
		posts.push({
			item,
			body: await render(entry.body),
			previousSlugs: entry.previousSlugs,
			comments: entry.comments,
		});
	}
	const notes = await Promise.all(
		snapshot.notes.map(async (note) => ({
			id: note.id,
			publishedAt: published(note),
			updatedAt: note.updatedAt,
			body: await render(note.body),
			images: note.images.map((ref) => library.image(ref)),
		})),
	);
	const pages = await Promise.all(
		snapshot.pages.map(async (page) => ({
			...page,
			url: urls.page(page.slug),
			description: excerpt(page.body, 140),
			body: await render(page.body),
		})),
	);
	const albums = snapshot.albums.map(
		({ id, slug, title, description, period, cover: ref, photos, updatedAt, publishedAt }) => ({
			id,
			slug,
			title,
			description,
			period,
			publishedAt: published({ id, publishedAt }),
			updatedAt,
			url: urls.album(slug),
			cover: cover(ref),
			photos: photos.map((photo) => ({
				...library.image(photo, photo.caption),
				camera: library.byId.get(photo.mediaId)?.camera,
			})),
		}),
	);
	const projects = snapshot.projects.map((project) => ({
		...project,
		cover: cover(project.cover),
	}));
	return {
		origin,
		generatedAt: snapshot.generatedAt,
		site: { ...site, author: { ...site.author, avatar: cover(site.author.avatar) } },
		posts,
		pages,
		notes,
		albums,
		projects,
		friends: snapshot.friends,
		guestbookComments: snapshot.guestbookComments,
	};
}

export type Content = Awaited<ReturnType<typeof prepareContent>>;
export type PostItem = Content['posts'][number]['item'];
