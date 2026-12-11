import type {
	Album,
	MediaRef,
	MediaUsage,
	Note,
	Page,
	Post,
	Project,
	SiteSettings,
} from '@bakablog/contract';
import { referencedMediaIds } from '@bakablog/markdown/media';
import type { Documents } from './db.ts';
import { invalid } from './errors.ts';

export function referencedMedia(item: Post | Note | Page | Album | Project | SiteSettings) {
	if ('author' in item) return item.author.avatar ? [item.author.avatar.mediaId] : [];
	const ids = 'body' in item ? referencedMediaIds(item.body) : [];
	if ('photos' in item) ids.push(...item.photos.map((photo) => photo.mediaId));
	if ('cover' in item && item.cover) ids.push(item.cover.mediaId);
	if ('images' in item) ids.push(...item.images.map((image) => image.mediaId));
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
	for (const note of store.notes.iterate())
		add(referencedMedia(note), {
			kind: 'note',
			trashed: false,
			id: note.id,
			label: Array.from(note.body).slice(0, 20).join(''),
		});
	for (const album of store.albums.iterate())
		add(referencedMedia(album), {
			kind: 'album',
			id: album.id,
			label: album.title,
			trashed: false,
		});
	for (const project of store.projects.iterate())
		add(referencedMedia(project), {
			kind: 'project',
			id: project.id,
			label: project.name,
			trashed: false,
		});
	for (const page of store.pages.iterate())
		add(referencedMedia(page), { kind: 'page', id: page.id, label: page.title, trashed: false });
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
