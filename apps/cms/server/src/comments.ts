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
import type { Receive } from './submissions.ts';

// 留言开关只控制新投稿。已有留言的展示取决于所属文章及顶层留言是否公开。
const publicContext = `(post_id IS NULL OR EXISTS (
	SELECT 1 FROM posts WHERE id=comments.post_id AND status='published' AND deleted_at IS NULL
)) AND (parent_id IS NULL OR EXISTS (
	SELECT 1 FROM comments AS root WHERE root.id=comments.parent_id AND root.status='approved'
))`;
const publicFilter = `status='approved' AND ${publicContext}`;

export function comments(
	deps: Dependencies,
	store: Documents,
	changed: (id: string) => void,
	receive: Receive,
) {
	const { db } = deps;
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
	function moderate(item: AdminComment, status: CommentStatus, author: string) {
		// 待审上限只限制新投稿，队列已满时站主仍可撤回误批的留言。
		const { id } = item;
		if (status === item.status) return false;
		records.update(id, { ...item, status });
		if (
			(status === 'approved' || item.status === 'approved') &&
			records.count(`WHERE id=? AND ${publicContext}`, id)
		)
			changed(id);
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
		for (const { id, parentId } of items) {
			if (parentId !== null && selected.has(parentId)) continue;
			for (const row of db
				.prepare(`SELECT id FROM comments WHERE (id=? OR parent_id=?) AND ${publicFilter}`)
				.all(id, id))
				changed(String(row.id));
			count += 1 + records.count('WHERE parent_id=?', id);
			records.remove(id);
			activity(deps, 'comment.delete', author, '留言', id);
		}
		return { count };
	}
	return {
		moderate: (id: string, status: CommentStatus, author: string) =>
			moderate(records.get(id), status, author),
		moderateBatch(ids: string[], status: CommentStatus, author: string) {
			// 批准时先公开顶层，撤回时先隐藏回复，让每条被审核的留言按可见时的状态记账。
			const items = [...new Set(ids)].map((id) => records.get(id));
			const first = (item: AdminComment) =>
				status === 'approved' ? item.parentId === null : item.parentId !== null;
			items.sort((a, b) => Number(first(b)) - Number(first(a)));
			return { count: items.filter((item) => moderate(item, status, author)).length };
		},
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
				FROM json_each(?) AS target
				CROSS JOIN comments ON post_id IS target.value AND status='approved'
				WHERE parent_id IS NULL AND (target.value IS NULL OR EXISTS (
					SELECT 1 FROM posts WHERE id=target.value AND status='published' AND deleted_at IS NULL
				)) ORDER BY comments.rowid`)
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
			const website = input.website ?? null;
			receive(
				'comment',
				address,
				[input.postId, parentId, input.nickname, website, input.body],
				pending,
				(id, createdAt, source) => {
					records.insert(id, {
						id,
						postId: input.postId,
						parentId,
						nickname: input.nickname,
						website,
						body: input.body,
						isOwner: false,
						status: 'pending',
						createdAt,
					});
					db.prepare('UPDATE comments SET source_hash=? WHERE id=?').run(source, id);
				},
			);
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
			changed(item.id);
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
