import type {
	FriendInput,
	Note,
	NoteCreate,
	NoteUpdate,
	noteListQuerySchema,
	PageInput,
	PageKey,
	Post,
	PostCreate,
	PostListQuery,
	PostUpdate,
	PublishStatus,
	SiteSettings,
} from '@bakablog/contract';
import { noteSchema, postSchema } from '@bakablog/contract';
import type { z } from 'zod';
import { type Identity, requireAccess } from './auth.ts';
import type { Documents } from './db.ts';
import type { Dependencies } from './deps.ts';
import { ApiError, missing } from './errors.ts';
import { checkMedia, referencedMedia } from './references.ts';

const newestPublished = "WHERE status='published' ORDER BY data ->> 'publishedAt' DESC, rowid DESC";
const friendOrder = "ORDER BY data ->> 'sort', rowid";

export function content(deps: Dependencies, store: Documents) {
	const { db, newId } = deps;
	const now = () => deps.now().toISOString();
	function changed(publication = true) {
		db.prepare('UPDATE deploy_progress SET generation=generation+1, published=published+?').run(
			Number(publication),
		);
	}
	function revision(post: Post, author: string) {
		const id = newId();
		store.revisions.insert(id, {
			id,
			postId: post.id,
			title: post.title,
			body: post.body,
			author,
			createdAt: now(),
		});
	}
	function savePost(post: Post, input: PostUpdate, author: string, restore = false) {
		if (
			input.slug &&
			db.prepare('SELECT 1 FROM posts WHERE slug=? AND id<>?').get(input.slug, post.id)
		)
			throw new ApiError('conflict', '文章 slug 已被使用');
		checkMedia(store, input.cover, 'cover.mediaId');
		const next = postSchema.parse({ ...post, ...input });
		if (!restore && JSON.stringify(next) === JSON.stringify(post)) return post;
		next.updatedAt = now();
		store.posts.update(post.id, next);
		if (restore || next.title !== post.title || next.body !== post.body) revision(next, author);
		if (next.status === 'published') changed();
		return next;
	}
	function publication<T extends Post | Note>(item: T, status: PublishStatus): T {
		if (item.status === status) return item;
		const time = now();
		changed();
		return {
			...item,
			status,
			updatedAt: time,
			publishedAt: item.publishedAt ?? (status === 'published' ? time : null),
		};
	}
	function generatedSlug(title: string) {
		const base =
			title
				.toLowerCase()
				.replace(/[^a-z0-9]+/g, '-')
				.slice(0, 80)
				.replace(/^-|-$/g, '') || 'post';
		let slug = base;
		let suffix = 2;
		while (db.prepare('SELECT 1 FROM posts WHERE slug=?').get(slug)) slug = `${base}-${suffix++}`;
		return slug;
	}
	function listPosts(query: PostListQuery) {
		const tests: string[] = [];
		const args: string[] = [];
		if (query.channel) {
			tests.push("data ->> 'channel'=?");
			args.push(query.channel);
		}
		if (query.status) {
			tests.push('status=?');
			args.push(query.status);
		}
		if (query.tag) {
			tests.push("EXISTS (SELECT 1 FROM json_each(posts.data,'$.tags') WHERE value=?)");
			args.push(query.tag);
		}
		if (query.q) {
			tests.push(
				'(' +
					['title', 'summary', 'body']
						.map((key) => `instr(lower(data ->> '${key}'),lower(?))>0`)
						.join(' OR ') +
					')',
			);
			args.push(query.q, query.q, query.q);
		}
		const where = tests.length ? `WHERE ${tests.join(' AND ')}` : '';
		const posts = store.posts.list(
			`${where} ORDER BY data ->> 'updatedAt' DESC, rowid DESC LIMIT ? OFFSET ?`,
			...args,
			query.limit,
			query.offset,
		);
		return {
			items: posts.map(({ body: _body, ...summary }) => summary),
			total: store.posts.count(where, ...args),
		};
	}
	function statusCounts(collection: Documents['posts'] | Documents['notes']) {
		return {
			draft: collection.count("WHERE status='draft'"),
			published: collection.count("WHERE status='published'"),
		};
	}
	return {
		listPosts,
		createPost(input: PostCreate, author: string) {
			const slug = input.slug ?? generatedSlug(input.title);
			if (db.prepare('SELECT 1 FROM posts WHERE slug=?').get(slug))
				throw new ApiError('conflict', '文章 slug 已被使用');
			checkMedia(store, input.cover, 'cover.mediaId');
			const time = now();
			const post: Post = {
				...input,
				summary: input.summary ?? '',
				tags: input.tags ?? [],
				series: input.series ?? null,
				cover: input.cover ?? null,
				pinned: input.pinned ?? false,
				id: newId(),
				slug,
				status: 'draft',
				publishedAt: null,
				createdAt: time,
				updatedAt: time,
			};
			store.posts.insert(post.id, post);
			revision(post, author);
			return post;
		},
		updatePost(id: string, input: PostUpdate, author: string) {
			return savePost(store.posts.get(id), input, author);
		},
		deletePost(id: string) {
			if (store.posts.get(id).status === 'published') changed();
			store.posts.remove(id);
		},
		publishPost(id: string, status: PublishStatus) {
			return store.posts.update(id, publication(store.posts.get(id), status));
		},
		listRevisions(id: string) {
			store.posts.get(id);
			return { items: store.revisions.list('WHERE post_id=? ORDER BY rowid DESC', id) };
		},
		restore(id: string, revisionId: string, author: string) {
			const rev = store.revisions.get(revisionId);
			if (rev.postId !== id) missing();
			return savePost(store.posts.get(id), { title: rev.title, body: rev.body }, author, true);
		},
		tags() {
			const items = db
				.prepare(`SELECT tag,count(*) AS count FROM (
				SELECT DISTINCT posts.id, tags.value AS tag FROM posts, json_each(posts.data,'$.tags') AS tags
			) GROUP BY tag ORDER BY count DESC,tag`)
				.all();
			return { items };
		},
		listNotes(query: z.output<typeof noteListQuerySchema>) {
			const where = query.status ? 'WHERE status=?' : '';
			const args = query.status ? [query.status] : [];
			return {
				items: store.notes.list(
					`${where} ORDER BY data ->> 'createdAt' DESC, rowid DESC LIMIT ? OFFSET ?`,
					...args,
					query.limit,
					query.offset,
				),
				total: store.notes.count(where, ...args),
			};
		},
		createNote(input: NoteCreate, identity: Identity) {
			if ((input.status ?? 'published') === 'published') requireAccess(identity, 'content:publish');
			const images = input.images ?? [];
			for (const [i, ref] of images.entries()) checkMedia(store, ref, `images.${i}.mediaId`);
			const time = now();
			const status = input.status ?? 'published';
			const note: Note = {
				id: newId(),
				body: input.body,
				images,
				status,
				createdAt: time,
				updatedAt: time,
				publishedAt: status === 'published' ? time : null,
			};
			if (status === 'published') changed();
			return store.notes.insert(note.id, note);
		},
		updateNote(id: string, input: NoteUpdate) {
			const note = store.notes.get(id);
			for (const [i, ref] of (input.images ?? []).entries())
				checkMedia(store, ref, `images.${i}.mediaId`);
			const next = noteSchema.parse({ ...note, ...input });
			if (JSON.stringify(next) === JSON.stringify(note)) return note;
			if (note.status === 'published') changed();
			return store.notes.update(id, { ...next, updatedAt: now() });
		},
		deleteNote(id: string) {
			if (store.notes.get(id).status === 'published') changed();
			store.notes.remove(id);
		},
		publishNote(id: string, status: PublishStatus) {
			return store.notes.update(id, publication(store.notes.get(id), status));
		},
		friends: () => ({ items: store.friends.list(friendOrder) }),
		createFriend(input: FriendInput) {
			const id = newId();
			changed(false);
			return store.friends.insert(id, { id, ...input });
		},
		updateFriend(id: string, input: FriendInput) {
			const item = { id, ...input };
			if (JSON.stringify(store.friends.get(id)) !== JSON.stringify(item)) changed(false);
			return store.friends.update(id, item);
		},
		deleteFriend(id: string) {
			store.friends.remove(id);
			changed(false);
		},
		updatePage(key: PageKey, input: PageInput) {
			const page = store.pages.get(key);
			if (page.title === input.title && page.body === input.body) return page;
			changed(false);
			return store.pages.update(key, { key, ...input, updatedAt: now() });
		},
		updateSite(input: SiteSettings) {
			checkMedia(store, input.author.avatar, 'author.avatar.mediaId');
			if (JSON.stringify(store.settings.get('site')) !== JSON.stringify(input)) changed(false);
			return store.settings.update('site', input);
		},
		stats() {
			return {
				posts: statusCounts(store.posts),
				notes: statusCounts(store.notes),
				media: store.media.count(),
				pendingDeploy: Boolean(
					db.prepare('SELECT 1 FROM deploy_progress WHERE generation>deployed').get(),
				),
				lastDeploy: store.deployRecords.list('ORDER BY rowid DESC LIMIT 1')[0] ?? null,
			};
		},
		snapshot() {
			const posts = store.posts.list(newestPublished);
			const notes = store.notes.list(newestPublished);
			const pages = store.pages.list();
			const site = store.settings.get('site');
			const ids = [...new Set([...posts, ...notes, ...pages, site].flatMap(referencedMedia))];
			const media = store.media.list(
				'WHERE id IN (SELECT value FROM json_each(?)) ORDER BY rowid',
				JSON.stringify(ids),
			);
			return {
				generatedAt: now(),
				site,
				posts,
				notes,
				pages,
				friends: store.friends.list(friendOrder),
				media,
			};
		},
	};
}
