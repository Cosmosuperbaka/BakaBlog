import { createHmac } from 'node:crypto';
import {
	type AdminComment,
	type CommentListItem,
	type CommentListQuery,
	type CommentStatus,
	type CommentSubmit,
	floors,
	type PublicComment,
	postStatusSchema,
} from '@bakablog/contract';
import { activity } from './activity.ts';
import type { Documents } from './db.ts';
import type { Dependencies } from './deps.ts';
import { ApiError, invalid, missing } from './errors.ts';

const tenMinutes = 600_000;
const day = 86_400_000;
// 留言开关只控制新投稿。已有留言的展示取决于所属文章及顶层留言是否公开。
const publicContext = `(post_id IS NULL OR EXISTS (
	SELECT 1 FROM posts WHERE id=comments.post_id AND status='published' AND deleted_at IS NULL
)) AND (parent_id IS NULL OR EXISTS (
	SELECT 1 FROM comments AS root WHERE root.id=comments.parent_id AND root.status='approved'
))`;
const publicFilter = `status='approved' AND ${publicContext}`;

export function comments(deps: Dependencies, store: Documents, changed: () => void) {
	const { config, db } = deps;
	const shortLimit = config.commentLimit10m ?? 3;
	const dailyLimit = config.commentLimitDay ?? 20;
	const pendingLimit = config.commentPendingLimit ?? 500;
	const hops = config.trustedProxyHops ?? 0;
	if (
		![shortLimit, dailyLimit, pendingLimit].every((n) => Number.isSafeInteger(n) && n > 0) ||
		!Number.isSafeInteger(hops) ||
		hops < 0
	)
		throw new Error('留言配额须为正整数，代理层数须为非负整数');
	if (config.readerOrigin) {
		const origin = new URL(config.readerOrigin);
		if (
			origin.origin !== config.readerOrigin ||
			!['http:', 'https:'].includes(origin.protocol) ||
			(config.production && origin.protocol !== 'https:')
		)
			throw new Error('读者来源须为精确的站点来源，生产要求 HTTPS');
		if (!/^[0-9a-f]{64}$/i.test(config.commentHashKey ?? ''))
			throw new Error('请配置独立的 32 字节留言散列密钥');
	}
	const key = Buffer.from(config.commentHashKey ?? '', 'hex');
	const digest = (purpose: string, value: string) =>
		createHmac('sha256', key).update(purpose).update('\0').update(value).digest('hex');
	const records = store.comments;
	const pending = () => records.count("WHERE status='pending'");
	function checkPost(id: string | null) {
		if (id === null) return;
		const post = store.posts.get(id);
		if (post.status !== 'published' || post.deletedAt !== null) missing();
		return post;
	}
	function root(postId: string | null, parentId: string | null) {
		if (parentId === null) return null;
		const parent = records.get(parentId);
		if (parent.postId !== postId || parent.status !== 'approved')
			invalid('parentId', '只能回复同一处已批准的留言');
		if (parent.parentId !== null && records.get(parent.parentId).status !== 'approved')
			invalid('parentId', '顶层留言尚未批准');
		return parent.parentId ?? parent.id;
	}
	function moderate(id: string, status: CommentStatus, author: string) {
		// 待审上限只限制新投稿，队列已满时站主仍可撤回误批的留言。
		const item = records.get(id);
		if (status === item.status) return false;
		records.update(id, { ...item, status });
		if (
			(status === 'approved' || item.status === 'approved') &&
			records.count(`WHERE id=? AND ${publicContext}`, id)
		)
			changed();
		activity(
			deps,
			'comment.moderate',
			author,
			{ approved: '批准', pending: '待审核', spam: '垃圾' }[status],
			id,
		);
		return true;
	}
	function remove(ids: string[], author: string) {
		const selected = new Set(ids);
		// 先校验全部 ID。根与回复同时选中时，回复只随根级联删除一次。
		const items = [...selected].map((id) => records.get(id));
		let count = 0;
		let visible = false;
		for (const { id, parentId } of items) {
			if (parentId !== null && selected.has(parentId)) continue;
			visible ||= records.count(`WHERE id=? AND ${publicFilter}`, id) > 0;
			count += 1 + records.count('WHERE parent_id=?', id);
			records.remove(id);
			activity(deps, 'comment.delete', author, '留言', id);
		}
		if (visible) changed();
		return { count };
	}
	return {
		pending,
		moderate,
		remove,
		list(q: CommentListQuery, withPosts = false) {
			const filters: string[] = [],
				args: string[] = [];
			if (q.status) {
				filters.push('status=?');
				args.push(q.status);
			}
			if (q.postId) {
				filters.push('post_id=?');
				args.push(q.postId);
			}
			if (q.guestbook) filters.push('post_id IS NULL');
			const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
			const page = records.list(
				`${where} ORDER BY rowid DESC LIMIT ? OFFSET ?`,
				...args,
				q.limit,
				q.offset,
			);
			// 只读取本页涉及的讨论区的公开顶层索引，避免按条读取正文或按分页重新编号。
			const targets = JSON.stringify([...new Set(page.map((item) => item.postId))]);
			const roots = db
				.prepare(`SELECT comments.id,post_id,data->>'createdAt' AS time
				FROM json_each(?) AS target JOIN comments ON post_id IS target.value
				WHERE parent_id IS NULL AND ${publicFilter} ORDER BY comments.rowid`)
				.all(targets);
			const numbers = new Map<string, number>();
			for (const group of Map.groupBy(roots, (row) => row.post_id).values()) {
				for (const root of floors(
					group.map((row) => ({ id: String(row.id), parentId: null, createdAt: String(row.time) })),
				))
					numbers.set(root.id, root.floor);
			}
			const parents = new Map(
				db
					.prepare(
						"SELECT id,data->>'nickname' AS nickname FROM comments WHERE id IN (SELECT value FROM json_each(?))",
					)
					.all(JSON.stringify(page.map((item) => item.parentId)))
					.map((row) => [String(row.id), String(row.nickname)]),
			);
			const posts = db
				.prepare(`SELECT id,data->>'title' AS title,status,deleted_at FROM posts WHERE
				(? AND deleted_at IS NULL AND EXISTS (SELECT 1 FROM comments WHERE post_id=posts.id))
				OR id IN (SELECT value FROM json_each(?)) ORDER BY data->>'updatedAt' DESC`)
				.all(Number(withPosts), targets);
			const byId = new Map(posts.map((row) => [String(row.id), row]));
			const canSpamSource = new Set(
				db
					.prepare(`SELECT id FROM comments WHERE status='pending' AND source_hash IS NOT NULL
				AND id IN (SELECT value FROM json_each(?))`)
					.all(JSON.stringify(page.map(({ id }) => id)))
					.map((row) => String(row.id)),
			);
			return {
				items: page.map((item): CommentListItem => {
					const post = item.postId ? byId.get(item.postId) : undefined;
					return {
						...item,
						postTitle: post ? String(post.title) : null,
						postStatus: !post
							? null
							: post.deleted_at
								? 'trashed'
								: postStatusSchema.parse(post.status),
						canSpamSource: canSpamSource.has(item.id),
						parentNickname: item.parentId ? (parents.get(item.parentId) ?? null) : null,
						floor: numbers.get(item.parentId ?? item.id) ?? null,
					};
				}),
				total: records.count(where, ...args),
				...(withPosts && {
					posts: posts
						.filter((row) => row.deleted_at === null)
						.map(({ id, title }) => ({ id: String(id), title: String(title) })),
				}),
			};
		},
		approved(postId: string | null): PublicComment[] {
			return records
				.list(`WHERE post_id IS ? AND ${publicFilter} ORDER BY rowid`, postId)
				.map(({ status: _status, ...item }) => item);
		},
		submit(input: CommentSubmit, address: string) {
			const site = store.settings.get('site'),
				post = checkPost(input.postId);
			if (!site.commentsEnabled || !(post?.commentsEnabled ?? site.guestbookEnabled))
				throw new ApiError('forbidden', '这里已关闭留言');
			const parentId = root(input.postId, input.parentId ?? null);
			const source = digest('source', address);
			const website = input.website ?? null;
			const fingerprint = digest(
				'submission',
				JSON.stringify([input.postId, parentId, input.nickname, website, input.body]),
			);
			const now = deps.now();
			const t = now.getTime();
			const usage = db
				.prepare(`SELECT count(*) AS daily,
				count(*) FILTER (WHERE received_at>?) AS recent,
				count(*) FILTER (WHERE received_at>? AND fingerprint=?) AS duplicate
				FROM comment_receipts WHERE source_hash=? AND received_at>?`)
				.get(t - tenMinutes, t - tenMinutes, fingerprint, source, t - day);
			if (Number(usage?.duplicate)) return;
			if (Number(usage?.recent) >= shortLimit || Number(usage?.daily) >= dailyLimit)
				throw new ApiError('rate_limited', '这个来源提交得太频繁，请稍后再试');
			if (pending() >= pendingLimit)
				throw new ApiError('rate_limited', '待审核留言已满，请等站主审核后再来');
			const id = deps.newId();
			records.insert(id, {
				id,
				postId: input.postId,
				parentId,
				nickname: input.nickname,
				website,
				body: input.body,
				isOwner: false,
				status: 'pending',
				createdAt: now.toISOString(),
			});
			db.prepare('UPDATE comments SET source_hash=? WHERE id=?').run(source, id);
			db.prepare(
				'INSERT INTO comment_receipts(source_hash,fingerprint,received_at) VALUES(?,?,?)',
			).run(source, fingerprint, t);
		},
		reply(id: string, body: string, author: string) {
			const target = records.get(id);
			checkPost(target.postId);
			const parentId = root(target.postId, id);
			const item: AdminComment = {
				id: deps.newId(),
				postId: target.postId,
				parentId,
				nickname: '站主',
				website: null,
				body,
				isOwner: true,
				status: 'approved',
				createdAt: deps.now().toISOString(),
			};
			records.insert(item.id, item);
			activity(deps, 'comment.reply', author, '站主回复', item.id);
			changed();
			return item;
		},
		spamSource(id: string, author: string) {
			const row = db.prepare('SELECT source_hash FROM comments WHERE id=?').get(id) ?? missing();
			if (typeof row.source_hash !== 'string') return invalid('id', '这条留言没有待审来源散列');
			const source = row.source_hash;
			const count = Number(
				db
					.prepare(
						"UPDATE comments SET data=json_set(data,'$.status','spam') WHERE source_hash=? AND status='pending'",
					)
					.run(source).changes,
			);
			if (count) activity(deps, 'comment.moderate', author, '同来源标记垃圾', id);
			return { count };
		},
	};
}
