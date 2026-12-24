import { isDeepStrictEqual } from 'node:util';
import type {
	AboutUpdate,
	FriendApply,
	FriendInput,
	FriendUpdate,
	Post,
	PostCreate,
	PostListQuery,
	PostPatch,
	PostSchedule,
	PostUpdate,
	SiteSettingsUpdate,
	WritingGuide,
	WritingGuideUpdate,
} from '@bakablog/contract';
import {
	friendInputSchema,
	limits,
	postRevisionListResponseSchema,
	postRevisionSchema,
	postSchema,
	tagListResponseSchema,
	unpublishable,
} from '@bakablog/contract';
import { syntaxGuide } from '@bakablog/markdown/guide';
import { lintBody, lintFigures, lintPost } from '@bakablog/markdown/lint';
import { readBody } from '@bakablog/markdown/reading';
import { activity } from './activity.ts';
import { type Actor, permits, requireAccess } from './auth.ts';
import { comments } from './comments.ts';
import { type Documents, transaction } from './db.ts';
import type { Dependencies } from './deps.ts';
import { ApiError, checkVersion, invalid, missing, parseInput } from './errors.ts';
import { checkMedia, referencedMedia } from './references.ts';
import { generatedSlug } from './slugs.ts';
import { statistics } from './statistics.ts';
import { submissions } from './submissions.ts';

/** 这个地址是文章现在的，或者用过的。 */
const hasSlug =
	"(slug=? OR EXISTS (SELECT 1 FROM json_each(posts.data,'$.previousSlugs') WHERE value=?))";
/** 搜文章时逐处找的地方。 */
const searched = [
	...['title', 'summary', 'body'].map((key) => `instr(lower(data ->> '${key}'),lower(?))>0`),
	'instr(slug,lower(?))>0',
	"EXISTS (SELECT 1 FROM json_each(posts.data,'$.previousSlugs') WHERE instr(value,lower(?))>0)",
];

function writeVersion<T extends { id: string; version: number }>(
	collection: { update(id: string, item: T): T },
	item: T,
) {
	return collection.update(item.id, { ...item, version: item.version + 1 });
}

/** 从 before 改到 after，中间被删掉或换掉的有多少个字。 */
function removed(before: string, after: string) {
	const most = Math.min(before.length, after.length);
	let head = 0;
	while (head < most && before[head] === after[head]) head++;
	let tail = 0;
	while (tail < most - head && before.at(-1 - tail) === after.at(-1 - tail)) tail++;
	return before.length - head - tail;
}

const publishedOrder = "ORDER BY data ->> 'publishedAt' DESC, rowid DESC";
const sortOrder = "ORDER BY data ->> 'sort', rowid";
const due = "deleted_at IS NULL AND status='scheduled' AND scheduled_at<=?";

export function content(deps: Dependencies, store: Documents, wake: (time: number) => void) {
	const { db, newId } = deps;
	const now = () => deps.now().toISOString();
	function changed(
		...[kind, id]: ['post' | 'friend' | 'comment', string] | ['settings' | 'about']
	) {
		const auto = kind === 'post' || kind === 'comment';
		db.prepare('UPDATE deploy_progress SET generation=generation+1, published=published+?').run(
			Number(auto),
		);
		db.prepare(`INSERT INTO pending_changes(kind,object_id,generation)
			SELECT ?,?,generation FROM deploy_progress WHERE id=1
			ON CONFLICT(kind,object_id) DO UPDATE SET generation=excluded.generation`).run(
			kind,
			id ?? '',
		);
	}
	const receive = submissions(deps);
	const discussion = comments(deps, store, (id) => changed('comment', id), receive);
	function checkCategory(category: string) {
		if (!store.settings.get('site').categories.includes(category))
			invalid('category', '请选择站点设置中已有的分类');
	}
	/** 正文里的引用拿它对照：媒体库的全部文件，和可以链接到的文章。 */
	function siteIndex() {
		const strings = (sql: string) =>
			new Set(
				db
					.prepare(sql)
					.all()
					.map((row) => String(row.value)),
			);
		return {
			mediaPaths: strings("SELECT data->>'path' AS value FROM media"),
			postSlugs: strings(`SELECT slug AS value FROM posts
				WHERE deleted_at IS NULL AND status='published'
				UNION ALL SELECT value FROM posts,json_each(data,'$.previousSlugs')
				WHERE deleted_at IS NULL AND status='published'`),
		};
	}
	/** 读者将要看到的正文先过一遍检查，图片与文件丢了的不放行。文章还不能是空的，关于页可以。 */
	function checkPublic(body: string, blank = false) {
		const issue = lintBody(readBody(body), siteIndex()).find(
			({ code }) => unpublishable.has(code) && !(blank && code === 'body-empty'),
		);
		if (!issue) return;
		invalid('body', issue.line === null ? issue.message : `第 ${issue.line} 行：${issue.message}`);
	}
	function getPost(id: string, trashed = false) {
		const post = store.posts.get(id);
		if (post.deletedAt && !trashed)
			throw new ApiError('not_found', '这篇文章在回收站里，先恢复再打开');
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
				`SELECT slug,data->>'title' AS title,deleted_at FROM posts WHERE id<>? AND ${hasSlug}`,
			)
			.get(id, slug, slug);
	}
	/** 地址被占着时说清是哪一篇、怎么才能用上。不能看内容的令牌只知道被占了。 */
	function checkSlug(slug: string, actor: Actor, id?: string) {
		const owner = postOwner(slug, id);
		if (!owner) return;
		const name = permits(actor, 'content:read') ? `《${owner.title}》` : '另一篇文章';
		const message = owner.deleted_at
			? `回收站里的${name}占着这个地址，永久删除那篇之后才能用`
			: owner.slug === slug
				? `${name}正在用这个地址`
				: `这个地址是${name}的旧地址，要用它，先在那篇的设置里去掉`;
		throw new ApiError('conflict', message, { slug: message });
	}
	/** 全部占用中的地址，包括旧地址与回收站里的文章。 */
	function occupiedSlugs() {
		const rows = db
			.prepare(`SELECT slug AS value FROM posts
			UNION SELECT value FROM posts,json_each(data,'$.previousSlugs')`)
			.all();
		return new Set(rows.map((row) => String(row.value)));
	}
	function requireNonDraftWrite(actor: Actor, item: Post) {
		if (item.status !== 'draft') requireAccess(actor, 'content:publish');
	}
	function pruneRevisions(postId: string) {
		// 最近一次发布的版本即使落在保留窗口外，也要留下。
		db.prepare(`DELETE FROM revisions WHERE post_id=:postId AND rowid <=
			(SELECT rowid FROM revisions WHERE post_id=:postId ORDER BY rowid DESC LIMIT 1 OFFSET :limit)
			AND rowid IS NOT (SELECT max(rowid) FROM revisions WHERE post_id=:postId AND sealed=1)`).run({
			postId,
			limit: limits.revisions,
		});
	}
	function revision(post: Post, actor: Actor, bodyChanged: boolean, restore = false) {
		const key = actor.kind === 'token' ? `token:${actor.record.id}` : 'session';
		const time = deps.now();
		const last = db
			.prepare(
				`SELECT id,actor_key,opened_at,sealed,words,data->>'body' AS body FROM revisions
				WHERE post_id=? ORDER BY rowid DESC LIMIT 1`,
			)
			.get(post.id);
		const merge =
			last &&
			!restore &&
			!last.sealed &&
			last.actor_key === key &&
			time.getTime() - Number(last.opened_at) <= 600_000 &&
			removed(String(last.body), post.body) <= 200;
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
		const words = bodyChanged || !last ? readBody(post.body).stats.words : Number(last.words);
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
		if (input.category !== undefined) checkCategory(input.category);
		if (input.slug && input.slug !== post.slug) checkSlug(input.slug, actor, post.id);
		checkMedia(store, input.cover, 'cover.mediaId');
		const next = postSchema.parse({ ...post, ...input });
		if (JSON.stringify(next) === JSON.stringify(post)) return writePost(post);
		const bodyChanged = next.body !== post.body;
		if (bodyChanged && post.status !== 'draft') checkPublic(next.body);
		activity(
			deps,
			restore ? 'post.revision_restore' : 'post.update',
			actor.name,
			next.title,
			next.id,
		);
		next.updatedAt = now();
		const contentChanged = bodyChanged || next.title !== post.title;
		if (contentChanged) next.contentUpdatedAt = next.updatedAt;
		if (next.slug !== post.slug && post.publishedAt)
			next.previousSlugs = [
				...post.previousSlugs.filter((s) => s !== next.slug && s !== post.slug),
				post.slug,
			].slice(-limits.previousSlugs);
		const saved = writePost(next);
		if (contentChanged) revision(next, actor, bodyChanged, restore);
		if (next.status === 'published') changed('post', next.id);
		return saved;
	}
	function setPublication(post: Post, status: 'draft' | 'published', author: string) {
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
		const time = now();
		if (post.status === 'published' || status === 'published') changed('post', id);
		return writePost({
			...post,
			status,
			updatedAt: time,
			publishedAt: post.publishedAt ?? (status === 'published' ? time : null),
			scheduledAt: null,
			scheduledBy: null,
		});
	}
	function listPosts(query: PostListQuery, trashed = false) {
		const shelf = `deleted_at IS ${trashed ? 'NOT NULL' : 'NULL'}`;
		const tests: string[] = [shelf];
		const args: string[] = [];
		if (query.category) {
			tests.push("data ->> 'category'=?");
			args.push(query.category);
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
			const { q } = query;
			// 贴进来的是文章网址就只列那一篇，正文里提到它的不算；认不出是哪篇，再当普通文字找。
			const slug = q.match(/(?:^|\/)posts\/([a-z0-9-]+)/i)?.[1]?.toLowerCase();
			if (slug && store.posts.count(`WHERE ${shelf} AND ${hasSlug}`, slug, slug)) {
				tests.push(hasSlug);
				args.push(slug, slug);
			} else {
				tests.push(`(${searched.join(' OR ')})`);
				args.push(...searched.map(() => q));
			}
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
	function tagCounts() {
		const items = db
			.prepare(`SELECT tag,count(*) AS count FROM (
			SELECT DISTINCT posts.id, tags.value AS tag FROM posts,json_each(posts.data,'$.tags') AS tags
			WHERE deleted_at IS NULL) GROUP BY tag ORDER BY count DESC,tag`)
			.all();
		return tagListResponseSchema.parse({ items });
	}
	function guide(): WritingGuide {
		return {
			...store.guide.get('guide'),
			syntax: syntaxGuide,
			categories: store.settings.get('site').categories,
			tags: tagCounts().items,
		};
	}
	function addFriend(
		input: FriendInput,
		author: string,
		action: 'friend.create' | 'friend.approve',
	) {
		const id = newId();
		changed('friend', id);
		activity(deps, action, author, input.name, id);
		return store.friends.insert(id, { id, version: 1, ...input });
	}
	return {
		comments: discussion,
		listPosts,
		getPost,
		tags: tagCounts,
		guide,
		updateGuide({ expectedVersion, conventions }: WritingGuideUpdate, author: string) {
			const saved = store.guide.get('guide');
			checkVersion(saved, expectedVersion);
			if (saved.conventions !== conventions) {
				store.guide.update('guide', { version: saved.version + 1, conventions });
				activity(deps, 'guide.update', author);
			}
			return guide();
		},
		async checkPost(id: string) {
			// 同一快照读取文章和引用目标，结束只读事务后再加载插件和布局。
			const { post, index } = transaction(
				db,
				() => ({ post: getPost(id), index: siteIndex() }),
				false,
			);
			index.postSlugs.add(post.slug);
			const reading = readBody(post.body);
			const issues = lintPost(post, reading, index);
			return { issues: [...issues, ...(await lintFigures(reading))], stats: reading.stats };
		},
		createPost(input: PostCreate, actor: Actor) {
			checkCategory(input.category);
			if (input.slug) checkSlug(input.slug, actor);
			const slug = input.slug ?? generatedSlug(input.title, occupiedSlugs());
			checkMedia(store, input.cover, 'cover.mediaId');
			const time = now();
			const post: Post = {
				...input,
				version: 1,
				summary: input.summary ?? '',
				tags: input.tags ?? [],
				origin: actor.kind === 'session' ? 'manual' : 'agent',
				cover: input.cover ?? null,
				commentsEnabled: input.commentsEnabled ?? true,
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
			if (post.status === 'published') changed('post', id);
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
			const post = currentPost(id, expectedVersion);
			if (post.status !== 'published') checkPublic(post.body);
			return setPublication(post, 'published', author);
		},
		duePosts: (at: string) =>
			db
				.prepare(
					`SELECT id,data->>'scheduledBy' AS actor FROM posts WHERE ${due} ORDER BY scheduled_at,rowid`,
				)
				.all(at)
				.map(({ id, actor }) => ({ id: String(id), actor: String(actor) })),
		/** 到点发布。正文在设定时已经查过，这里不再拦，免得图片后来丢了就一直发不出去。 */
		publishDue(id: string, actor: string, at: string) {
			// 列出名单之后，另一个实例可能已经改期、取消或发布了它。
			const [post] = store.posts.list(
				`WHERE id=? AND ${due} AND data->>'scheduledBy'=?`,
				id,
				at,
				actor,
			);
			if (post) setPublication(post, 'published', actor);
		},
		/** 这个时刻之后最早的一次定时。 */
		nextSchedule(at: string) {
			const row = db
				.prepare(
					'SELECT min(scheduled_at) AS at FROM posts WHERE scheduled_at>? AND deleted_at IS NULL',
				)
				.get(at);
			return row?.at ? Date.parse(String(row.at)) : Infinity;
		},
		postBySlug(slug: string) {
			return (
				store.posts.list(`WHERE deleted_at IS NULL AND ${hasSlug}`, slug, slug)[0] ?? missing()
			);
		},
		/**
		 * 读者打开的这个地址是哪一篇。前台还没重建时，改过的地址、撤回的文章都还在读者那边，照样认；
		 * 从来没有公开过的不认。
		 */
		publicPostId(slug: string) {
			const find = (from: string) =>
				db.prepare(`SELECT posts.id FROM ${from}=? AND data->>'publishedAt' IS NOT NULL`).get(slug)
					?.id as string | undefined;
			// 谁都能来问，不能为一个不存在的地址翻遍所有文章：旧地址只在改过网址的几篇里找，条件要写得和索引一样。
			return (
				find('posts WHERE slug') ??
				find(`posts,json_each(data->'$.previousSlugs')
					WHERE data->'$.previousSlugs'<>'[]' AND value`) ??
				null
			);
		},
		releaseSlug(id: string, slug: string, author: string) {
			const post = getPost(id);
			if (!post.previousSlugs.includes(slug)) missing();
			activity(deps, 'post.update', author, post.title, id);
			if (post.status === 'published') changed('post', id);
			return writePost({
				...post,
				previousSlugs: post.previousSlugs.filter((former) => former !== slug),
				updatedAt: now(),
			});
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
			checkPublic(post.body);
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
		submitApplication(input: FriendApply, address: string) {
			if (!store.settings.get('site').friendApplyEnabled)
				throw new ApiError('forbidden', '这里已关闭友链申请');
			const { name, url, description, avatarUrl = null, email = null } = input;
			receive(
				'friend',
				address,
				[name, url, avatarUrl, description, email],
				() => store.applications.count(),
				(id, createdAt) => {
					store.applications.insert(id, {
						id,
						createdAt,
						name,
						url,
						avatarUrl,
						description,
						email,
					});
				},
			);
		},
		approveApplication(id: string, author: string) {
			const { name, url, description, avatarUrl } = store.applications.get(id);
			const max = db.prepare("SELECT max(data->>'sort') AS last FROM friends").get()?.last;
			const sort = max == null ? 0 : Number(max) + 1;
			const input = parseInput(friendInputSchema, { name, url, description, avatarUrl, sort });
			const friend = addFriend(input, author, 'friend.approve');
			store.applications.remove(id);
			return friend;
		},
		rejectApplication(id: string, author: string) {
			store.applications.remove(id);
			activity(deps, 'friend.reject', author, '友链申请', id);
		},
		friends: () => ({ items: store.friends.list(sortOrder) }),
		createFriend(input: FriendInput, author: string) {
			return addFriend(input, author, 'friend.create');
		},
		updateFriend(id: string, { expectedVersion, ...input }: FriendUpdate, author: string) {
			const old = store.friends.get(id);
			checkVersion(old, expectedVersion);
			const item = { ...old, ...input };
			if (JSON.stringify(old) !== JSON.stringify(item)) {
				changed('friend', id);
				activity(deps, 'friend.update', author, input.name, id);
			}
			return writeVersion(store.friends, item);
		},
		deleteFriend(id: string, author: string) {
			activity(deps, 'friend.delete', author, store.friends.get(id).name, id);
			store.friends.remove(id);
			changed('friend', id);
		},
		updateAbout({ expectedVersion, body }: AboutUpdate, author: string) {
			const about = store.about.get('about');
			checkVersion(about, expectedVersion);
			const edited = body !== about.body;
			if (edited) {
				checkPublic(body, true);
				activity(deps, 'about.update', author, '关于页');
				changed('about');
			}
			return store.about.update('about', {
				version: about.version + 1,
				body,
				updatedAt: edited ? now() : about.updatedAt,
			});
		},
		updateSite({ expectedVersion, categoryRenames, ...input }: SiteSettingsUpdate, author: string) {
			const old = store.settings.get('site');
			checkVersion(old, expectedVersion);
			const renames = Object.entries(categoryRenames);
			if (!renames.length && isDeepStrictEqual(old, { ...input, version: old.version })) return old;
			for (const [from, to] of renames) {
				if (!old.categories.includes(from)) invalid('categories', `没有「${from}」这个分类`);
				if (!input.categories.includes(to)) invalid('categories', `改名后的「${to}」不在分类里`);
			}
			const removed = old.categories.filter(
				(category) =>
					!input.categories.includes(category) && !Object.hasOwn(categoryRenames, category),
			);
			if (removed.length) {
				const used = db
					.prepare(`SELECT data->>'category' AS category,count(*) AS n FROM posts
					WHERE data->>'category' IN (SELECT value FROM json_each(?)) GROUP BY category LIMIT 1`)
					.get(JSON.stringify(removed));
				if (used)
					invalid('categories', `分类「${used.category}」仍有 ${used.n} 篇文章在用（含回收站）`);
			}
			activity(deps, 'settings.update', author, '站点设置');
			checkMedia(store, input.author.avatar, 'author.avatar.mediaId');
			// 一条语句改完，互换两个名字也不会混。序号跟着推进，正开着这些文章的页面才知道别处改过。
			db.prepare(`UPDATE posts SET data=json_set(data,
				'$.category',(SELECT value FROM json_each(?1) WHERE key=data->>'category'),
				'$.version',(data->>'version')+1)
				WHERE data->>'category' IN (SELECT key FROM json_each(?1))`).run(
				JSON.stringify(categoryRenames),
			);
			changed('settings');
			return store.settings.update('site', { ...input, version: old.version + 1 });
		},
		stats: () => statistics(deps, store),
		snapshot() {
			const posts = store.posts.list(
				`WHERE deleted_at IS NULL AND status='published' ${publishedOrder}`,
			);
			const about = store.about.get('about');
			const site = store.settings.get('site');
			const ids = [...new Set([...posts, about, site].flatMap(referencedMedia))];
			const media = store.media.list(
				'WHERE id IN (SELECT value FROM json_each(?)) ORDER BY rowid',
				JSON.stringify(ids),
			);
			return {
				generatedAt: now(),
				site,
				posts: posts.map((post) => ({ ...post, comments: discussion.approved(post.id) })),
				guestbookComments: discussion.approved(null),
				about,
				friends: store.friends.list(sortOrder),
				media,
			};
		},
	};
}
