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

/** 每个媒体用在哪些地方。同一处用几次都只算一次；文章现在还用着的，不再提它的历史版本。 */
export function mediaReferences(store: Documents) {
	const uses = new Map<string, MediaUsage[]>();
	function add(ids: Iterable<string>, usage: MediaUsage) {
		for (const id of ids) {
			const items = uses.get(id);
			if (items) items.push(usage);
			else uses.set(id, [usage]);
		}
	}
	const past = new Map<string, string[]>();
	for (const { postId, body } of store.revisions.iterate()) {
		const ids = referencedMediaIds(body);
		if (ids.length) past.set(postId, [...(past.get(postId) ?? []), ...ids]);
	}
	const left: [Set<string>, MediaUsage][] = [];
	for (const post of store.posts.iterate()) {
		const usage = { id: post.id, label: post.title, trashed: post.deletedAt !== null };
		const ids = new Set(referencedMedia(post));
		add(ids, { kind: 'post', ...usage });
		const old = past.get(post.id)?.filter((id) => !ids.has(id));
		if (old) left.push([new Set(old), { kind: 'revision', ...usage }]);
	}
	add(new Set(referencedMedia(store.about.get('about'))), {
		kind: 'about',
		id: null,
		label: '关于页',
		trashed: false,
	});
	add(referencedMedia(store.settings.get('site')), {
		kind: 'settings',
		id: null,
		label: '作者头像',
		trashed: false,
	});
	// 历史版本排在最后，先看到现在就在用的。
	for (const [ids, usage] of left) add(ids, usage);
	return uses;
}
