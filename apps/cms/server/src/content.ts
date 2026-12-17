import type {
	Album,
	AlbumCreate,
	AlbumUpdate,
	FriendInput,
	FriendUpdate,
	Note,
	NoteCreate,
	NoteUpdate,
	PageInput,
	PageUpdate,
	Post,
	PostCreate,
	PostListQuery,
	PostPatch,
	PostSchedule,
	PostUpdate,
	ProjectInput,
	ProjectUpdate,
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
import { lintPostForPublish } from '@bakablog/markdown/lint';
import { measureText } from '@bakablog/markdown/stats';
import type { z } from 'zod';
import { activity } from './activity.ts';
import { type Actor, requireAccess } from './auth.ts';
import { comments } from './comments.ts';
import { type Documents, transaction } from './db.ts';
import type { Dependencies } from './deps.ts';
import { ApiError, invalid, missing } from './errors.ts';
import { checkMedia, referencedMedia } from './references.ts';
import { generatedSlug } from './slugs.ts';
import { statistics } from './statistics.ts';

type PublicationChange = ['draft', string] | ['published', string, number];

function checkVersion(
	item: { version: number },
	expectedVersion: number,
	message = '已在别处修改，请重新载入',
) {
	if (item.version !== expectedVersion)
		throw new ApiError('conflict', message, undefined, item.version);
}

function writeVersion<T extends { id: string; version: number }>(
	collection: { update(id: string, item: T): T },
	item: T,
) {
	return collection.update(item.id, { ...item, version: item.version + 1 });
}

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
		checkVersion(post, expectedVersion, '其他位置已修改文章，请对照后选择版本');
		return post;
	}
	function writePost(post: Post) {
		return writeVersion(store.posts, post);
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
	function tagCounts(management: boolean) {
		// 同一条内容只计一次，历史记录可能含重复标签。
		const scope = management
			? "UNION ALL SELECT DISTINCT projects.id, tags.value FROM projects,json_each(projects.data,'$.tags') AS tags"
			: 'WHERE deleted_at IS NULL';
		const items = db
			.prepare(`SELECT tag,count(*) AS count FROM (
			SELECT DISTINCT posts.id, tags.value AS tag FROM posts,json_each(posts.data,'$.tags') AS tags
			${scope}) GROUP BY tag ORDER BY count DESC,tag`)
			.all();
		return tagListResponseSchema.parse({ items });
	}
	function changeTag(from: string, to: string | null, author: string) {
		if (from === to) return { updated: 0 };
		const clause = "WHERE EXISTS (SELECT 1 FROM json_each(data,'$.tags') WHERE value=?)";
		const replace = (tags: string[]) =>
			to === null
				? tags.filter((tag) => tag !== from)
				: [...new Set(tags.map((tag) => (tag === from ? to : tag)))];
		let updated = 0,
			visible = false;
		for (const post of store.posts.list(clause, from)) {
			writePost({ ...post, tags: replace(post.tags), updatedAt: now() });
			updated++;
			if (!post.deletedAt && post.status === 'published') visible = true;
		}
		for (const project of store.projects.list(clause, from)) {
			writeVersion(store.projects, { ...project, tags: replace(project.tags) });
			updated++;
			visible = true;
		}
		if (visible) changed(false);
		if (updated) {
			if (to === null) activity(deps, 'tag.delete', author, from);
			else activity(deps, 'tag.rename', author, `${from} → ${to}`);
		}
		return { updated };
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
			tags: tagCounts(false).items,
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
	function validateAlbum(input: Pick<AlbumCreate, 'slug' | 'cover' | 'photos'>, id?: string) {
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
		tags: () => tagCounts(false),
		managementTags: () => tagCounts(true),
		guide,
		updateGuide(conventions: string, author: string) {
			if (store.guide.get('guide').conventions === conventions) return guide();
			store.guide.update('guide', { conventions });
			activity(deps, 'guide.update', author);
			return guide();
		},
		deleteTag: (tag: string, author: string) => changeTag(tag, null, author),
		renameTag: (from: string, to: string, author: string) => changeTag(from, to, author),
		async checkPost(id: string) {
			// 同一快照读取文章和引用目标，结束只读事务后再加载插件和布局。
			const { post, postSlugs, mediaPaths } = transaction(
				db,
				() => {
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
					return { post, postSlugs, mediaPaths };
				},
				false,
			);
			const issues = await lintPostForPublish(post, { postSlugs, mediaPaths });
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
				version: 1,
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
		updateNote(id: string, { expectedVersion, ...input }: NoteUpdate, actor: Actor) {
			const note = store.notes.get(id);
			requireNonDraftWrite(actor, note);
			checkVersion(note, expectedVersion);
			for (const [i, ref] of (input.images ?? []).entries())
				checkMedia(store, ref, `images.${i}.mediaId`);
			const next = noteSchema.parse({ ...note, ...input });
			if (JSON.stringify(next) === JSON.stringify(note)) return writeVersion(store.notes, note);
			activity(deps, 'note.update', actor.name, '短记', id);
			if (note.status === 'published') changed();
			return writeVersion(store.notes, { ...next, updatedAt: now() });
		},
		deleteNote(id: string, author: string) {
			if (store.notes.get(id).status === 'published') changed();
			store.notes.remove(id);
			activity(deps, 'note.delete', author, '短记', id);
		},
		publishNote(id: string, ...[status, author, expectedVersion]: PublicationChange) {
			const note = store.notes.get(id);
			if (status === 'published') checkVersion(note, expectedVersion);
			if (note.status === status) return writeVersion(store.notes, note);
			activity(
				deps,
				status === 'published' ? 'note.publish' : 'note.unpublish',
				author,
				'短记',
				id,
			);
			return writeVersion(store.notes, publication(note, status));
		},
		listAlbums: (q: z.output<typeof noteListQuerySchema>) => listByStatus(store.albums, q),
		createAlbum(input: AlbumCreate, author: string) {
			validateAlbum(input);
			const time = now(),
				id = newId();
			const item: Album = {
				version: 1,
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
		updateAlbum(id: string, { expectedVersion, ...input }: AlbumUpdate, actor: Actor) {
			const album = store.albums.get(id);
			requireNonDraftWrite(actor, album);
			checkVersion(album, expectedVersion);
			validateAlbum(input, id);
			const next = albumSchema.parse({ ...album, ...input });
			if (JSON.stringify(next) === JSON.stringify(album)) return writeVersion(store.albums, album);
			activity(deps, 'album.update', actor.name, next.title, id);
			if (album.status === 'published') changed();
			return writeVersion(store.albums, { ...next, updatedAt: now() });
		},
		publishAlbum(id: string, ...[status, author, expectedVersion]: PublicationChange) {
			const album = store.albums.get(id);
			if (status === 'published') checkVersion(album, expectedVersion);
			if (album.status === status) return writeVersion(store.albums, album);
			activity(
				deps,
				status === 'published' ? 'album.publish' : 'album.unpublish',
				author,
				album.title,
				id,
			);
			return writeVersion(store.albums, publication(album, status));
		},
		deleteAlbum(id: string, author: string) {
			const album = store.albums.get(id);
			if (album.status === 'published') changed();
			store.albums.remove(id);
			activity(deps, 'album.delete', author, album.title, id);
		},
		projects: () => ({ items: store.projects.list(sortOrder) }),
		createProject(input: ProjectInput, author: string) {
			checkMedia(store, input.cover, 'cover.mediaId');
			const id = newId();
			activity(deps, 'project.create', author, input.name, id);
			changed(false);
			return store.projects.insert(id, { id, version: 1, ...input });
		},
		updateProject(id: string, { expectedVersion, ...input }: ProjectUpdate, author: string) {
			const old = store.projects.get(id);
			checkVersion(old, expectedVersion);
			checkMedia(store, input.cover, 'cover.mediaId');
			const item = { ...old, ...input };
			if (JSON.stringify(old) !== JSON.stringify(item)) {
				activity(deps, 'project.update', author, item.name, id);
				changed(false);
			}
			return writeVersion(store.projects, item);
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
			return store.friends.insert(id, { id, version: 1, ...input });
		},
		updateFriend(id: string, { expectedVersion, ...input }: FriendUpdate, author: string) {
			const old = store.friends.get(id);
			checkVersion(old, expectedVersion);
			const item = { ...old, ...input };
			if (JSON.stringify(old) !== JSON.stringify(item)) {
				changed(false);
				activity(deps, 'friend.update', author, input.name, id);
			}
			return writeVersion(store.friends, item);
		},
		deleteFriend(id: string, author: string) {
			activity(deps, 'friend.delete', author, store.friends.get(id).name, id);
			store.friends.remove(id);
			changed(false);
		},
		pages: () => ({ items: store.pages.list(sortOrder) }),
		createPage(input: PageInput, author: string) {
			checkPageSlug(input.slug);
			const id = newId(),
				time = now();
			activity(deps, 'page.create', author, input.title, id);
			changed(false);
			return store.pages.insert(id, { id, version: 1, ...input, createdAt: time, updatedAt: time });
		},
		updatePage(id: string, { expectedVersion, ...input }: PageUpdate, author: string) {
			const old = store.pages.get(id);
			checkVersion(old, expectedVersion);
			checkPageSlug(input.slug, id);
			const item = { ...old, ...input };
			if (JSON.stringify(old) !== JSON.stringify(item)) {
				activity(deps, 'page.update', author, item.title, id);
				changed(false);
				item.updatedAt = now();
			}
			return writeVersion(store.pages, item);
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
