import { defineCollection } from 'astro:content';
import { snapshot } from './lib/snapshot.ts';

// 快照在同步脚本里已经按契约校验过，这里只负责把 Markdown 渲染进内容仓库。
const posts = defineCollection({
	loader: {
		name: 'cms-posts',
		async load({ store, renderMarkdown, generateDigest }) {
			store.clear();
			for (const post of snapshot.posts) {
				store.set({
					id: post.slug,
					data: post,
					body: post.body,
					rendered: await renderMarkdown(post.body),
					digest: generateDigest(post),
				});
			}
		},
	},
});

const notes = defineCollection({
	loader: {
		name: 'cms-notes',
		async load({ store, renderMarkdown, generateDigest }) {
			store.clear();
			for (const note of snapshot.notes) {
				store.set({
					id: note.id,
					data: note,
					body: note.body,
					rendered: await renderMarkdown(note.body),
					digest: generateDigest(note),
				});
			}
		},
	},
});

const pages = defineCollection({
	loader: {
		name: 'cms-pages',
		async load({ store, renderMarkdown, generateDigest }) {
			store.clear();
			for (const page of snapshot.pages) {
				store.set({
					id: page.key,
					data: page,
					body: page.body,
					rendered: await renderMarkdown(page.body),
					digest: generateDigest(page),
				});
			}
		},
	},
});

export const collections = { posts, notes, pages };
