import type {
	Album,
	AlbumCreate,
	AlbumUpdate,
	FriendInput,
	Note,
	NoteCreate,
	NoteUpdate,
	PageInput,
	Post,
	PostCreate,
	PostListQuery,
	PostUpdate,
	ProjectInput,
	PublishStatus,
	SiteSettings,
	WritingGuide,
} from '@bakablog/contract';
import {
	albumSchema,
	channelNotes,
	channelSchema,
	lintIssueSchema,
	type noteListQuerySchema,
	noteSchema,
	postSchema,
	tagListResponseSchema,
} from '@bakablog/contract';
import { syntaxGuide } from '@bakablog/markdown/guide';
import { lintPost } from '@bakablog/markdown/lint';
import { measureText } from '@bakablog/markdown/stats';
import type { z } from 'zod';
import { activity } from './activity.ts';
import { type Identity, requireAccess } from './auth.ts';
import type { Documents } from './db.ts';
import type { Dependencies } from './deps.ts';
import { ApiError, invalid, missing } from './errors.ts';
import { checkMedia, referencedMedia } from './references.ts';
import { generatedSlug } from './slugs.ts';
import { statistics } from './statistics.ts';

const publishedOrder = "ORDER BY data ->> 'publishedAt' DESC, rowid DESC";
const newestPublished = `WHERE status='published' ${publishedOrder}`;
const sortOrder = "ORDER BY data ->> 'sort', rowid";

export function content(deps: Dependencies, store: Documents, wake: (time: number) => void) {
	const { db, newId } = deps;
	const now = () => deps.now().toISOString();
	function changed(publication = true) {
		db.prepare('UPDATE deploy_progress SET generation=generation+1, published=published+?').run(
			Number(publication),
		);
	}
	function getPost(id: string, trashed = false) {
		const post = store.posts.get(id);
		return Boolean(post.deletedAt) === trashed ? post : missing();
	}
	function postOwner(slug: string, id = '') {
		return db
			.prepare(
				"SELECT deleted_at FROM posts WHERE id<>? AND (slug=? OR EXISTS (SELECT 1 FROM json_each(data,'$.previousSlugs') WHERE value=?))",
			)
			.get(id, slug, slug);
	}
	function checkSlug(slug: string, id?: string) {
		const owner = postOwner(slug, id);
		if (owner)
			throw new ApiError(
				'conflict',
				owner.deleted_at ? '这个地址被回收站里的文章占用' : '文章地址已被使用',
			);
	}
	function revision(post: Post, author: string) {
		const [last] = store.revisions.list('WHERE post_id=? ORDER BY rowid DESC LIMIT 1', post.id);
		const merge =
			last &&
			last.author === author &&
			deps.now().getTime() - Date.parse(last.createdAt) <= 600_000;
		const id = merge ? last.id : newId();
		const rev = {
			id,
			postId: post.id,
			title: post.title,
			body: post.body,
			author,
			createdAt: now(),
		};
		if (merge) store.revisions.update(id, rev);
		else store.revisions.insert(id, rev);
	}
	function updateWords(post: Post) {
		db.prepare('UPDATE posts SET words=? WHERE id=?').run(measureText(post.body).words, post.id);
	}
	function savePost(post: Post, input: PostUpdate, author: string, restore = false) {
		if (input.slug && input.slug !== post.slug) checkSlug(input.slug, post.id);
		checkMedia(store, input.cover, 'cover.mediaId');
		const next = postSchema.parse({ ...post, ...input });
		activity(deps, restore ? 'post.revision_restore' : 'post.update', author, next.title, next.id);
		if (!restore && JSON.stringify(next) === JSON.stringify(post)) return post;
		next.updatedAt = now();
		if (next.title !== post.title || next.body !== post.body)
			next.contentUpdatedAt = next.updatedAt;
		if (next.slug !== post.slug && post.publishedAt)
			next.previousSlugs = [
				...post.previousSlugs.filter((s) => s !== next.slug && s !== post.slug),
				post.slug,
			].slice(-20);
		store.posts.update(post.id, next);
		if (next.body !== post.body) updateWords(next);
		if (restore || next.title !== post.title || next.body !== post.body) revision(next, author);
		if (next.status === 'published') changed();
		return next;
	}
	function publication<T extends Post | Note | Album>(item: T, status: PublishStatus): T {
		if (item.status === status) return item;
		const time = now();
		if (item.status === 'published' || status === 'published') changed();
		return {
			...item,
			status,
			updatedAt: time,
			publishedAt: item.publishedAt ?? (status === 'published' ? time : null),
		};
	}
	function listPosts(query: PostListQuery, trashed = false) {
		const tests: string[] = [trashed ? 'deleted_at IS NOT NULL' : 'deleted_at IS NULL'];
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
		const where = `WHERE ${tests.join(' AND ')}`;
		const sort = trashed ? 'deleted_at' : "data ->> 'updatedAt'";
		const posts = store.posts.list(
			`${where} ORDER BY ${sort} DESC, rowid DESC LIMIT ? OFFSET ?`,
			...args,
			query.limit,
			query.offset,
		);
		return {
			items: posts.map(({ body: _body, ...summary }) => summary),
			total: store.posts.count(where, ...args),
		};
	}
	function tags() {
		const items = db
			.prepare(`SELECT tag,count(*) AS count FROM (
			SELECT DISTINCT posts.id, tags.value AS tag FROM posts,json_each(posts.data,'$.tags') AS tags
			WHERE deleted_at IS NULL) GROUP BY tag ORDER BY count DESC,tag`)
			.all();
		return tagListResponseSchema.parse({ items });
	}
	function guide(): WritingGuide {
		const series = db
			.prepare(
				`SELECT data->>'$.series.name' AS name,count(*) AS n FROM posts WHERE deleted_at IS NULL AND status IN ('draft','published') AND name IS NOT NULL GROUP BY name ORDER BY n DESC,name`,
			)
			.all();
		return {
			...store.guide.get('guide'),
			syntax: syntaxGuide,
			channels: channelSchema.options.map((key) => ({ key, ...channelNotes[key] })),
			tags: tags().items,
			series: series.map((row) => ({ name: String(row.name), count: Number(row.n) })),
		};
	}
	function listByStatus<T extends Note | Album>(
		collection: {
			list: (q: string, ...args: (string | number)[]) => T[];
			count: (q: string, ...args: string[]) => number;
		},
		query: z.output<typeof noteListQuerySchema>,
	) {
		const where = query.status ? 'WHERE status=?' : '';
		const args = query.status ? [query.status] : [];
		return {
			items: collection.list(
				`${where} ORDER BY data->>'createdAt' DESC,rowid DESC LIMIT ? OFFSET ?`,
				...args,
				query.limit,
				query.offset,
			),
			total: collection.count(where, ...args),
		};
	}
	function albumSlug(slug: string, id = '') {
		return Boolean(db.prepare('SELECT 1 FROM albums WHERE slug=? AND id<>?').get(slug, id));
	}
	function validateAlbum(input: AlbumUpdate, id?: string) {
		if (input.slug && albumSlug(input.slug, id)) throw new ApiError('conflict', '相册地址已被使用');
		checkMedia(store, input.cover, 'cover.mediaId');
		for (const [i, ref] of (input.photos ?? []).entries())
			checkMedia(store, ref, `photos.${i}.mediaId`);
	}
	function checkPageSlug(slug: string, id = '') {
		if (db.prepare("SELECT 1 FROM pages WHERE data->>'slug'=? AND id<>?").get(slug, id))
			throw new ApiError('conflict', '页面地址已被使用');
	}
	return {
		listPosts,
		getPost,
		tags,
		guide,
		updateGuide(conventions: string, author: string) {
			store.guide.update('guide', { conventions });
			activity(deps, 'guide.update', author);
			return guide();
		},
		renameTag(from: string, to: string, author: string) {
			let updated = 0,
				visible = false;
			if (from !== to)
				for (const post of store.posts.list(
					"WHERE EXISTS (SELECT 1 FROM json_each(data,'$.tags') WHERE value=?)",
					from,
				)) {
					store.posts.update(post.id, {
						...post,
						tags: [...new Set(post.tags.map((t) => (t === from ? to : t)))],
						updatedAt: now(),
					});
					updated++;
					if (!post.deletedAt && post.status === 'published') visible = true;
				}
			if (visible) changed(false);
			activity(deps, 'tag.rename', author, `${from} → ${to}`);
			return { updated };
		},
		checkPost(id: string) {
			const post = getPost(id);
			const strings = (sql: string) =>
				db
					.prepare(sql)
					.all()
					.map((r) => String(r.value));
			const postSlugs = new Set(
				strings("SELECT slug AS value FROM posts WHERE deleted_at IS NULL AND status='published'"),
			);
			postSlugs.add(post.slug);
			const mediaPaths = new Set(strings("SELECT data->>'path' AS value FROM media"));
			const issues = lintPost(post, { postSlugs, mediaPaths });
			// 失效地址可能长于契约允许的提示；错误种类和行号仍完整保留。
			for (const issue of issues)
				issue.message = issue.message
					.slice(0, lintIssueSchema.shape.message.maxLength ?? undefined)
					.toWellFormed();
			return { issues, stats: measureText(post.body) };
		},
		createPost(input: PostCreate, author: string) {
			const slug = input.slug ?? generatedSlug(input.title, 'post', (s) => Boolean(postOwner(s)));
			checkSlug(slug);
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
				scheduledAt: null,
				canonicalUrl: input.canonicalUrl ?? null,
				previousSlugs: [],
				contentUpdatedAt: time,
				deletedAt: null,
				createdAt: time,
				updatedAt: time,
			};
			store.posts.insert(post.id, post);
			revision(post, author);
			updateWords(post);
			activity(deps, 'post.create', author, post.title, post.id);
			return post;
		},
		updatePost(id: string, input: PostUpdate, author: string) {
			return savePost(getPost(id), input, author);
		},
		deletePost(id: string, author: string) {
			const post = getPost(id);
			if (post.status === 'published') changed();
			const time = now();
			store.posts.update(id, {
				...post,
				status: 'draft',
				scheduledAt: null,
				deletedAt: time,
				updatedAt: time,
			});
			db.prepare('UPDATE posts SET schedule_actor=NULL WHERE id=?').run(id);
			activity(deps, 'post.trash', author, post.title, id);
		},
		restoreTrash(id: string, author: string) {
			const post = getPost(id, true);
			activity(deps, 'post.restore', author, post.title, id);
			return store.posts.update(id, {
				...post,
				status: 'draft',
				scheduledAt: null,
				deletedAt: null,
				updatedAt: now(),
			});
		},
		purge(id: string, author: string) {
			const post = getPost(id, true);
			store.posts.remove(id);
			activity(deps, 'post.purge', author, post.title, id);
		},
		publishPost(id: string, status: PublishStatus, author: string) {
			const post = getPost(id);
			db.prepare('UPDATE posts SET schedule_actor=NULL WHERE id=?').run(id);
			activity(
				deps,
				status === 'published' ? 'post.publish' : 'post.unpublish',
				author,
				post.title,
				id,
			);
			return store.posts.update(id, { ...publication(post, status), scheduledAt: null });
		},
		schedulePost(id: string, at: string, author: string) {
			const post = getPost(id);
			if (Date.parse(at) <= deps.now().getTime()) invalid('at', '定时时间必须晚于当前时间');
			if (post.status !== 'draft') throw new ApiError('conflict', '只有草稿可以设定定时发布');
			const next = store.posts.update(id, {
				...post,
				status: 'scheduled',
				scheduledAt: new Date(at).toISOString(),
				updatedAt: now(),
			});
			db.prepare('UPDATE posts SET schedule_actor=? WHERE id=?').run(author, id);
			activity(deps, 'post.schedule', author, post.title, id);
			wake(Date.parse(at));
			return next;
		},
		listRevisions(id: string) {
			getPost(id);
			return { items: store.revisions.list('WHERE post_id=? ORDER BY rowid DESC', id) };
		},
		restore(id: string, revisionId: string, author: string) {
			const rev = store.revisions.get(revisionId);
			if (rev.postId !== id) missing();
			return savePost(getPost(id), { title: rev.title, body: rev.body }, author, true);
		},
		listNotes: (q: z.output<typeof noteListQuerySchema>) => listByStatus(store.notes, q),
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
			activity(
				deps,
				'note.create',
				identity.kind === 'guest' ? '未知' : identity.name,
				'短记',
				note.id,
			);
			return store.notes.insert(note.id, note);
		},
		updateNote(id: string, input: NoteUpdate, author: string) {
			const note = store.notes.get(id);
			for (const [i, ref] of (input.images ?? []).entries())
				checkMedia(store, ref, `images.${i}.mediaId`);
			activity(deps, 'note.update', author, '短记', id);
			const next = noteSchema.parse({ ...note, ...input });
			if (JSON.stringify(next) === JSON.stringify(note)) return note;
			if (note.status === 'published') changed();
			return store.notes.update(id, { ...next, updatedAt: now() });
		},
		deleteNote(id: string, author: string) {
			if (store.notes.get(id).status === 'published') changed();
			store.notes.remove(id);
			activity(deps, 'note.delete', author, '短记', id);
		},
		publishNote(id: string, status: PublishStatus, author: string) {
			activity(
				deps,
				status === 'published' ? 'note.publish' : 'note.unpublish',
				author,
				'短记',
				id,
			);
			return store.notes.update(id, publication(store.notes.get(id), status));
		},
		listAlbums: (q: z.output<typeof noteListQuerySchema>) => listByStatus(store.albums, q),
		createAlbum(input: AlbumCreate, author: string) {
			validateAlbum(input);
			const time = now(),
				id = newId();
			const item: Album = {
				...input,
				id,
				slug: input.slug ?? generatedSlug(input.title, 'album', albumSlug),
				description: input.description ?? '',
				period: input.period ?? '',
				place: input.place ?? '',
				photos: input.photos ?? [],
				cover: input.cover ?? null,
				status: 'draft',
				publishedAt: null,
				createdAt: time,
				updatedAt: time,
			};
			activity(deps, 'album.create', author, item.title, id);
			return store.albums.insert(id, item);
		},
		updateAlbum(id: string, input: AlbumUpdate, author: string) {
			const album = store.albums.get(id);
			validateAlbum(input, id);
			const next = albumSchema.parse({ ...album, ...input });
			activity(deps, 'album.update', author, next.title, id);
			if (JSON.stringify(next) === JSON.stringify(album)) return album;
			if (album.status === 'published') changed();
			return store.albums.update(id, { ...next, updatedAt: now() });
		},
		publishAlbum(id: string, status: PublishStatus, author: string) {
			const album = store.albums.get(id);
			activity(
				deps,
				status === 'published' ? 'album.publish' : 'album.unpublish',
				author,
				album.title,
				id,
			);
			return store.albums.update(id, publication(album, status));
		},
		deleteAlbum(id: string, author: string) {
			const album = store.albums.get(id);
			if (album.status === 'published') changed();
			store.albums.remove(id);
			activity(deps, 'album.delete', author, album.title, id);
		},
		projects: () => ({ items: store.projects.list(sortOrder) }),
		saveProject(id: string | null, input: ProjectInput, author: string) {
			const old = id === null ? null : store.projects.get(id);
			checkMedia(store, input.cover, 'cover.mediaId');
			const item = { id: id ?? newId(), ...input };
			activity(deps, old ? 'project.update' : 'project.create', author, item.name, item.id);
			if (JSON.stringify(old) !== JSON.stringify(item)) changed(false);
			return old ? store.projects.update(item.id, item) : store.projects.insert(item.id, item);
		},
		deleteProject(id: string, author: string) {
			activity(deps, 'project.delete', author, store.projects.get(id).name, id);
			store.projects.remove(id);
			changed(false);
		},
		friends: () => ({ items: store.friends.list(sortOrder) }),
		createFriend(input: FriendInput, author: string) {
			const id = newId();
			changed(false);
			activity(deps, 'friend.create', author, input.name, id);
			return store.friends.insert(id, { id, ...input });
		},
		updateFriend(id: string, input: FriendInput, author: string) {
			const item = { id, ...input };
			if (JSON.stringify(store.friends.get(id)) !== JSON.stringify(item)) changed(false);
			activity(deps, 'friend.update', author, input.name, id);
			return store.friends.update(id, item);
		},
		deleteFriend(id: string, author: string) {
			activity(deps, 'friend.delete', author, store.friends.get(id).name, id);
			store.friends.remove(id);
			changed(false);
		},
		pages: () => ({ items: store.pages.list(sortOrder) }),
		savePage(id: string | null, input: PageInput, author: string) {
			const old = id === null ? null : store.pages.get(id);
			checkPageSlug(input.slug, id ?? '');
			const time = now();
			const item = {
				id: id ?? newId(),
				...input,
				createdAt: old?.createdAt ?? time,
				updatedAt: old?.updatedAt ?? time,
			};
			activity(deps, old ? 'page.update' : 'page.create', author, item.title, item.id);
			if (old && JSON.stringify(old) === JSON.stringify(item)) return old;
			changed(false);
			return old
				? store.pages.update(item.id, { ...item, updatedAt: time })
				: store.pages.insert(item.id, item);
		},
		deletePage(id: string, author: string) {
			activity(deps, 'page.delete', author, store.pages.get(id).title, id);
			store.pages.remove(id);
			changed(false);
		},
		updateSite(input: SiteSettings, author: string) {
			activity(deps, 'settings.update', author, '站点设置');
			checkMedia(store, input.author.avatar, 'author.avatar.mediaId');
			if (JSON.stringify(store.settings.get('site')) !== JSON.stringify(input)) changed(false);
			return store.settings.update('site', input);
		},
		stats: () => statistics(deps, store),
		snapshot() {
			const posts = store.posts.list(
				`WHERE deleted_at IS NULL AND status='published' ${publishedOrder}`,
			);
			const notes = store.notes.list(newestPublished);
			const pages = store.pages.list(sortOrder),
				albums = store.albums.list(newestPublished),
				projects = store.projects.list(sortOrder);
			const site = store.settings.get('site');
			const ids = [
				...new Set(
					[...posts, ...notes, ...pages, ...albums, ...projects, site].flatMap(referencedMedia),
				),
			];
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
				albums,
				projects,
				friends: store.friends.list(sortOrder),
				media,
			};
		},
	};
}
