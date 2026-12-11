import type { MediaRef, Note, Page, Post, SiteSettings } from '@bakablog/contract';
import type { Documents } from './db.ts';
import { invalid } from './errors.ts';

export function bodyMedia(body: string) {
	return Array.from(
		body.matchAll(/(?<![A-Za-z0-9_.%:/~-])\/media\/([A-Za-z0-9_-]+)\/[^\s<>"')\]]+/gu),
		(match) => match[1] as string,
	);
}

export function referencedMedia(item: Post | Note | Page | SiteSettings) {
	if ('author' in item) return item.author.avatar ? [item.author.avatar.mediaId] : [];
	const ids = bodyMedia(item.body);
	if ('cover' in item && item.cover) ids.push(item.cover.mediaId);
	if ('images' in item) ids.push(...item.images.map((image) => image.mediaId));
	return ids;
}

export function checkMedia(store: Documents, ref: MediaRef | null | undefined, field: string) {
	if (ref && !store.media.count('WHERE id=?', ref.mediaId)) invalid(field, '媒体不存在');
}

export function mediaOwners(store: Documents, id: string) {
	const owners: string[] = [];
	for (const post of store.posts.list())
		if (referencedMedia(post).includes(id)) owners.push(`文章「${post.title}」(${post.id})`);
	for (const note of store.notes.list())
		if (referencedMedia(note).includes(id)) owners.push(`短记 ${note.id}`);
	for (const page of store.pages.list())
		if (referencedMedia(page).includes(id)) owners.push(`页面「${page.title}」`);
	if (referencedMedia(store.settings.get('site')).includes(id)) owners.push('作者头像');
	for (const revision of store.revisions.list())
		if (bodyMedia(revision.body).includes(id))
			owners.push(`文章 ${revision.postId} 的修订 ${revision.id}`);
	return owners;
}
