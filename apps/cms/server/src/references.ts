import type { About, MediaRef, MediaUsage, Post, SiteSettings } from '@bakablog/contract';
import { referencedMediaIds } from '@bakablog/markdown/media';
import type { Documents } from './db.ts';
import { invalid } from './errors.ts';

export function referencedMedia(item: Post | About | SiteSettings) {
	if ('author' in item) return item.author.avatar ? [item.author.avatar.mediaId] : [];
	const ids = referencedMediaIds(item.body);
	if ('cover' in item && item.cover) ids.push(item.cover.mediaId);
	return ids;
}

export function checkMedia(store: Documents, ref: MediaRef | null | undefined, field: string) {
	if (ref && !store.media.count('WHERE id=?', ref.mediaId)) invalid(field, '媒体不存在');
}

// 同一对象里的多处引用只计一次。历史单独登记，避免把旧版误报为当前引用。
export function mediaReferences(store: Documents) {
	const owners = new Map<string, MediaUsage[]>();
	const historical = new Set<string>();
	function add(ids: string[], owner: MediaUsage) {
		for (const id of new Set(ids)) {
			const items = owners.get(id) ?? [];
			items.push(owner);
			owners.set(id, items);
		}
	}
	for (const post of store.posts.iterate())
		add(referencedMedia(post), {
			kind: 'post',
			id: post.id,
			label: post.title,
			trashed: post.deletedAt !== null,
		});
	add(referencedMedia(store.about.get('about')), {
		kind: 'about',
		id: null,
		label: '关于页',
		trashed: false,
	});
	add(referencedMedia(store.settings.get('site')), {
		kind: 'settings',
		trashed: false,
		id: null,
		label: '站点设置',
	});
	for (const revision of store.revisions.iterate())
		for (const id of referencedMediaIds(revision.body)) historical.add(id);
	return { owners, historical };
}
