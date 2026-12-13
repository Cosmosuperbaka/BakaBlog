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
	PostPatch,
	PostSchedule,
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
	type noteListQuerySchema,
	noteSchema,
	PREVIOUS_SLUGS_LIMIT,
	postRevisionListResponseSchema,
	postRevisionSchema,
	postSchema,
	REVISIONS_PER_POST,
	tagListResponseSchema,
} from '@bakablog/contract';
import { syntaxGuide } from '@bakablog/markdown/guide';
import { lintPost } from '@bakablog/markdown/lint';
import { measureText } from '@bakablog/markdown/stats';
import type { z } from 'zod';
import { activity } from './activity.ts';
import { type Actor, requireAccess } from './auth.ts';
import { comments } from './comments.ts';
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
	const discussion = comments(deps, store, changed);
	function getPost(id: string, trashed = false) {
		const post = store.posts.get(id);
		return Boolean(post.deletedAt) === trashed ? post : missing();
	}
	function currentPost(id: string, expectedVersion: number, actor?: Actor) {
		const post = getPost(id);
		if (actor) requireNonDraftWrite(actor, post);
		if (post.version !== expectedVersion)
			throw new ApiError(
				'conflict',
				'其他位置已修改文章，请对照后选择版本',
				undefined,
				post.version,
			);
		return post;
	}
	function writePost(post: Post) {
		return store.posts.update(post.id, { ...post, version: post.version + 1 });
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
	function requireNonDraftWrite(actor: Actor, item: Post | Note | Album) {
		if (item.status !== 'draft') requireAccess(actor, 'content:publish');
	}
	function pruneRevisions(postId: string) {
		// 最近一次发布的版本即使落在保留窗口外，也要留下。
		db.prepare(`DELETE FROM revisions WHERE post_id=:postId AND rowid <=
			(SELECT rowid FROM revisions WHERE post_id=:postId ORDER BY rowid DESC LIMIT 1 OFFSET :limit)
			AND rowid IS NOT (SELECT max(rowid) FROM revisions WHERE post_id=:postId AND sealed=1)`).run({
			postId,
			limit: REVISIONS_PER_POST,
		});
	}
	function revision(post: Post, actor: Actor, bodyChanged: boolean, restore = false) {
		const key = actor.kind === 'token' ? `token:${actor.record.id}` : 'session';
		const time = deps.now();
		const last = db
			.prepare(
				'SELECT id,actor_key,opened_at,sealed,words FROM revisions WHERE post_id=? ORDER BY rowid DESC LIMIT 1',
			)
			.get(post.id);
		const merge =
			last &&
			!restore &&
			!last.sealed &&
			last.actor_key === key &&
			time.getTime() - Number(last.opened_at) <= 600_000;
		const id = merge ? String(last.id) : newId();
		const data = JSON.stringify(
			postRevisionSchema.parse({
				id,
				postId: post.id,
				title: post.title,
				body: post.body,
				author: actor.name,
				createdAt: time.toISOString(),
			}),
		);
		const words = bodyChanged || !last ? measureText(post.body).words : Number(last.words);
		if (bodyChanged) db.prepare('UPDATE posts SET words=? WHERE id=?').run(words, post.id);
		if (merge) {
			db.prepare('UPDATE revisions SET data=?,words=? WHERE id=?').run(data, words, id);
		} else {
			db.prepare('INSERT INTO revisions(id,data,words,actor_key,opened_at) VALUES(?,?,?,?,?)').run(
				id,
				data,
				words,
				key,
				time.getTime(),
			);
			pruneRevisions(post.id);
		}
	}
	function getRevision(postId: string, revisionId: string) {
		const revision = store.revisions.get(revisionId);
		return revision.postId === postId ? revision : missing();
	}
	function savePost(post: Post, input: PostPatch, actor: Actor, restore = false) {
		if (input.slug && input.slug !== post.slug) checkSlug(input.slug, post.id);
		checkMedia(store, input.cover, 'cover.mediaId');
		const next = postSchema.parse({ ...post, ...input });
		if (JSON.stringify(next) === JSON.stringify(post)) return writePost(post);
		activity(
			deps,
			restore ? 'post.revision_restore' : 'post.update',
			actor.name,
			next.title,
			next.id,
		);
		next.updatedAt = now();
		const bodyChanged = next.body !== post.body;
		const contentChanged = bodyChanged || next.title !== post.title;
		if (contentChanged) next.contentUpdatedAt = next.updatedAt;
		if (next.slug !== post.slug && post.publishedAt)
			next.previousSlugs = [
				...post.previousSlugs.filter((s) => s !== next.slug && s !== post.slug),
				post.slug,
			].slice(-PREVIOUS_SLUGS_LIMIT);
		const saved = writePost(next);
		if (contentChanged) revision(next, actor, bodyChanged, restore);
		if (next.status === 'published') changed();
		return saved;
	}
	function publication<T extends Post | Note | Album>(item: T, status: PublishStatus): T {
		const time = now();
		if (item.status === 'published' || status === 'published') changed();
		return {
			...item,
			status,
			updatedAt: time,
			publishedAt: item.publishedAt ?? (status === 'published' ? time : null),
		};
	}
	function setPublication(post: Post, status: PublishStatus, author: string) {
		const { id } = post;
		if (post.status === status) return writePost(post);
		if (status === 'published') {
			db.prepare(`UPDATE revisions SET sealed=1 WHERE rowid=(
					SELECT rowid FROM revisions WHERE post_id=? ORDER BY rowid DESC LIMIT 1)`).run(id);
			pruneRevisions(id);
		}
		activity(
			deps,
			status === 'published' ? 'post.publish' : 'post.unpublish',
			author,
			post.title,
			id,
		);
		return writePost({
			...publication(post, status),
			scheduledAt: null,
			scheduledBy: null,
		});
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
				`SELECT data->>'$.series.name' AS name,count(*) AS n FROM posts WHERE deleted_at IS NULL AND name IS NOT NULL GROUP BY name ORDER BY n DESC,name`,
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
		comments: discussion,
		listPosts,
		getPost,
		tags,
		guide,
		updateGuide(conventions: string, author: string) {
			if (store.guide.get('guide').conventions === conventions) return guide();
			store.guide.update('guide', { conventions });
			activity(deps, 'guide.update', author);
			return guide();
		},
		deleteTag(tag: string, author: string) {
			const clause = "WHERE EXISTS (SELECT 1 FROM json_each(data,'$.tags') WHERE value=?)";
			let updated = 0,
				visible = false;
			const keep = (value: string) => value !== tag;
			for (const post of store.posts.list(clause, tag)) {
				writePost({ ...post, tags: post.tags.filter(keep), updatedAt: now() });
				updated++;
				if (!post.deletedAt && post.status === 'published') visible = true;
			}
			for (const project of store.projects.list(clause, tag)) {
				store.projects.update(project.id, { ...project, tags: project.tags.filter(keep) });
				updated++;
				visible = true;
			}
			if (visible) changed(false);
			if (updated) activity(deps, 'tag.delete', author, tag);
			return { updated };
		},
		renameTag(from: string, to: string, author: string) {
			let updated = 0,
				visible = false;
			if (from !== to)
				for (const post of store.posts.list(
					"WHERE EXISTS (SELECT 1 FROM json_each(data,'$.tags') WHERE value=?)",
					from,
				)) {
					writePost({
						...post,
						tags: [...new Set(post.tags.map((t) => (t === from ? to : t)))],
						updatedAt: now(),
					});
					updated++;
					if (!post.deletedAt && post.status === 'published') visible = true;
				}
			if (visible) changed(false);
			if (updated) activity(deps, 'tag.rename', author, `${from} → ${to}`);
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
				strings(`SELECT slug AS value FROM posts WHERE deleted_at IS NULL AND status='published'
					UNION ALL SELECT value FROM posts,json_each(data,'$.previousSlugs')
					WHERE deleted_at IS NULL AND status='published'`),
			);
			postSlugs.add(post.slug);
			const mediaPaths = new Set(strings("SELECT data->>'path' AS value FROM media"));
			const issues = lintPost(post, { postSlugs, mediaPaths });
			return { issues, stats: measureText(post.body) };
		},
		createPost(input: PostCreate, actor: Actor) {
			const slug = input.slug ?? generatedSlug(input.title, 'post', (s) => Boolean(postOwner(s)));
			checkSlug(slug);
			checkMedia(store, input.cover, 'cover.mediaId');
			const time = now();
			const post: Post = {
				...input,
				version: 1,
				summary: input.summary ?? '',
				tags: input.tags ?? [],
				series: input.series ?? null,
				cover: input.cover ?? null,
				commentsEnabled: input.commentsEnabled ?? true,
				pinned: input.pinned ?? false,
				id: newId(),
				slug,
				status: 'draft',
				publishedAt: null,
				scheduledAt: null,
				scheduledBy: null,
				canonicalUrl: input.canonicalUrl ?? null,
				previousSlugs: [],
				contentUpdatedAt: time,
				deletedAt: null,
				createdAt: time,
				updatedAt: time,
			};
			store.posts.insert(post.id, post);
			revision(post, actor, true);
			activity(deps, 'post.create', actor.name, post.title, post.id);
			return post;
		},
		updatePost(id: string, input: PostUpdate, actor: Actor) {
			const { expectedVersion, ...patch } = input;
			return savePost(currentPost(id, expectedVersion, actor), patch, actor);
		},
		deletePost(id: string, actor: Actor) {
			const post = getPost(id);
			requireNonDraftWrite(actor, post);
			if (post.status === 'published') changed();
			const time = now();
			writePost({
				...post,
				status: 'draft',
				scheduledAt: null,
				scheduledBy: null,
				deletedAt: time,
				updatedAt: time,
			});
			activity(deps, 'post.trash', actor.name, post.title, id);
		},
		restoreTrash(id: string, author: string) {
			const post = getPost(id, true);
			activity(deps, 'post.restore', author, post.title, id);
			return writePost({
				...post,
				status: 'draft',
				scheduledAt: null,
				scheduledBy: null,
				deletedAt: null,
				updatedAt: now(),
			});
		},
		purge(id: string, author: string) {
			const post = getPost(id, true);
			writePost(post);
			store.posts.remove(id);
			activity(deps, 'post.purge', author, post.title, id);
		},
		publishPost(id: string, expectedVersion: number, author: string) {
			return setPublication(currentPost(id, expectedVersion), 'published', author);
		},
		unpublishPost(id: string, author: string) {
			return setPublication(getPost(id), 'draft', author);
		},
		schedulePost(id: string, { at, expectedVersion }: PostSchedule, author: string) {
			const post = currentPost(id, expectedVersion);
			if (post.status === 'published') throw new ApiError('conflict', '已发布文章不能设定定时发布');
			if (Date.parse(at) <= deps.now().getTime()) invalid('at', '定时时间必须晚于当前时间');
			const scheduledAt = new Date(at).toISOString();
			if (post.scheduledAt === scheduledAt && post.scheduledBy === author) return writePost(post);
			const next = writePost({
				...post,
				status: 'scheduled',
				scheduledAt,
				scheduledBy: author,
				updatedAt: now(),
			});
			activity(deps, 'post.schedule', author, post.title, id);
			wake(Date.parse(at));
			return next;
		},
		listRevisions(id: string) {
			getPost(id);
			const items = db
				.prepare(`SELECT id,post_id AS postId,data->>'title' AS title,
				data->>'author' AS author,data->>'createdAt' AS createdAt,words
				FROM revisions WHERE post_id=? ORDER BY rowid DESC`)
				.all(id);
			return postRevisionListResponseSchema.parse({ items });
		},
		revisionById(id: string, revisionId: string) {
			getPost(id);
			return getRevision(id, revisionId);
		},
		restore(id: string, revisionId: string, expectedVersion: number, actor: Actor) {
			const post = currentPost(id, expectedVersion, actor);
			const rev = getRevision(id, revisionId);
			return savePost(post, { title: rev.title, body: rev.body }, actor, true);
		},
		listNotes: (q: z.output<typeof noteListQuerySchema>) => listByStatus(store.notes, q),
		createNote(input: NoteCreate, identity: Actor) {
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
			activity(deps, 'note.create', identity.name, '短记', note.id);
			return store.notes.insert(note.id, note);
		},
		updateNote(id: string, input: NoteUpdate, actor: Actor) {
			const note = store.notes.get(id);
			requireNonDraftWrite(actor, note);
			for (const [i, ref] of (input.images ?? []).entries())
				checkMedia(store, ref, `images.${i}.mediaId`);
			const next = noteSchema.parse({ ...note, ...input });
			if (JSON.stringify(next) === JSON.stringify(note)) return note;
			activity(deps, 'note.update', actor.name, '短记', id);
			if (note.status === 'published') changed();
			return store.notes.update(id, { ...next, updatedAt: now() });
		},
		deleteNote(id: string, author: string) {
			if (store.notes.get(id).status === 'published') changed();
			store.notes.remove(id);
			activity(deps, 'note.delete', author, '短记', id);
		},
		publishNote(id: string, status: PublishStatus, author: string) {
			const note = store.notes.get(id);
			if (note.status === status) return note;
			activity(
				deps,
				status === 'published' ? 'note.publish' : 'note.unpublish',
				author,
				'短记',
				id,
			);
			return store.notes.update(id, publication(note, status));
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
		updateAlbum(id: string, input: AlbumUpdate, actor: Actor) {
			const album = store.albums.get(id);
			requireNonDraftWrite(actor, album);
			validateAlbum(input, id);
			const next = albumSchema.parse({ ...album, ...input });
			if (JSON.stringify(next) === JSON.stringify(album)) return album;
			activity(deps, 'album.update', actor.name, next.title, id);
			if (album.status === 'published') changed();
			return store.albums.update(id, { ...next, updatedAt: now() });
		},
		publishAlbum(id: string, status: PublishStatus, author: string) {
			const album = store.albums.get(id);
			if (album.status === status) return album;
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
			if (old && JSON.stringify(old) === JSON.stringify(item)) return old;
			activity(deps, old ? 'project.update' : 'project.create', author, item.name, item.id);
			changed(false);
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
			const old = store.friends.get(id);
			if (JSON.stringify(old) === JSON.stringify(item)) return old;
			changed(false);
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
			if (old && JSON.stringify(old) === JSON.stringify(item)) return old;
			activity(deps, old ? 'page.update' : 'page.create', author, item.title, item.id);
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
			const old = store.settings.get('site');
			if (JSON.stringify(old) === JSON.stringify(input)) return old;
			activity(deps, 'settings.update', author, '站点设置');
			checkMedia(store, input.author.avatar, 'author.avatar.mediaId');
			changed(false);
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
				posts: posts.map((post) => ({ ...post, comments: discussion.approved(post.id) })),
				guestbookComments: discussion.approved(null),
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
