import type { CommentListItem, CommentStatus } from '@bakablog/contract';
import type { Client } from './api.ts';
import type { Overview } from './operations.svelte.ts';
import { PagedList, Task } from './state.svelte.ts';

export function canReply(item: CommentListItem) {
	return (
		item.status === 'approved' &&
		!item.isOwner &&
		item.floor !== null &&
		(item.postId === null || item.postStatus === 'published')
	);
}

export function comments(api: Client, summary: Overview) {
	let posts = $state.raw<{ value: string; label: string }[]>([]);
	let request = 0;
	const list = new PagedList(async (query?: Parameters<Client['commentList']>[0]) => {
		const current = ++request;
		const page = await api.commentList(query);
		if (current !== request) return page;
		selected = [];
		// 换了一页，正在回复的那条不在了就收起；写的字按留言记着，回来还在。
		if (!page.items.some(({ id }) => id === replyTo)) replyTo = null;
		posts = (page.posts ?? []).map(({ id, title }) => ({
			value: id,
			label: title || '（无标题）',
		}));
		return page;
	});
	const action = new Task();
	/** 发回复另记一件事：没发出去的原因显示在回复框里，不和审核的混在一起。 */
	const sending = new Task();
	let selected = $state.raw<string[]>([]);
	let replyTo = $state<string | null>(null);
	/** 写到一半的回复，按留言记。 */
	const drafts = $state<Record<string, string>>({});
	let result = $state<{ kind: 'deleted' | 'approved' | 'spam'; count: number } | null>(null);
	let owner = $state<'all' | 'guestbook' | 'post'>('all');
	let postId = $state('');
	function locked() {
		return list.busy || action.busy || sending.busy;
	}
	function validSelection() {
		if (locked() || !selected.length) return false;
		const page = new Set(list.items.map(({ id }) => id));
		return selected.every((id) => page.has(id));
	}
	function batch(status: 'approved' | 'spam') {
		if (!validSelection()) return Promise.resolve(false);
		return mutate(async () => {
			const ids = selected;
			result = { kind: status, ...(await api.commentBatchStatus({ ids, status })) };
			if (status === 'spam') discard(ids);
		});
	}
	/** 留言已经处理掉，写到一半的回复不再需要。 */
	function discard(ids: readonly string[]) {
		for (const id of ids) delete drafts[id];
		if (replyTo && ids.includes(replyTo)) replyTo = null;
	}
	function read(page: number) {
		selected = [];
		result = null;
		list.filters.guestbook = owner === 'guestbook' ? 'true' : undefined;
		// 还没选定文章时保留下拉框的选择，查询不限来源。
		list.filters.postId = owner === 'post' && postId ? postId : undefined;
		return list.open(page);
	}
	function mutate(change: () => Promise<unknown>, task = action) {
		return task.run(async () => {
			result = null;
			await change();
			selected = [];
			await Promise.all([list.load(), summary.load()]);
		});
	}
	return {
		list,
		action,
		sending,
		apply: () => read(1),
		refresh: () => read(list.page),
		/** 来源按已经填好的筛选选好，从第几页看起。 */
		open(page: number) {
			postId = list.filters.postId ?? '';
			owner = list.filters.guestbook ? 'guestbook' : postId ? 'post' : 'all';
			return read(page);
		},
		get result() {
			return result;
		},
		set result(value) {
			result = value;
		},
		get posts() {
			return posts;
		},
		get selected() {
			return selected;
		},
		get locked() {
			return locked();
		},
		get everyone() {
			const ids = new Set(selected);
			return (
				ids.size > 0 && ids.size === list.items.length && list.items.every(({ id }) => ids.has(id))
			);
		},
		get replyTo() {
			return replyTo;
		},
		/** 正在写的那条回复。 */
		get body() {
			return (replyTo && drafts[replyTo]) || '';
		},
		set body(value) {
			if (replyTo) drafts[replyTo] = value;
		},
		drafted: (id: string) => !!drafts[id]?.trim(),
		get unsent() {
			return Object.values(drafts).some((text) => text.trim());
		},
		get owner() {
			return owner;
		},
		set owner(value) {
			owner = value;
		},
		get postId() {
			return postId;
		},
		set postId(value) {
			postId = value;
		},
		go(page: number) {
			selected = [];
			return list.go(page);
		},
		select(id: string, checked: boolean) {
			if (
				locked() ||
				selected.includes(id) === checked ||
				!list.items.some((item) => item.id === id)
			)
				return;
			selected = checked ? [...selected, id] : selected.filter((value) => value !== id);
		},
		selectAll(all: boolean) {
			if (locked()) return;
			selected = all ? list.items.map(({ id }) => id) : [];
		},
		moderate: (id: string, status: CommentStatus) =>
			mutate(async () => {
				await api.commentStatus(id, { status });
				if (status === 'spam') discard([id]);
			}),
		/** 打开哪一条的回复框，null 是收起。 */
		startReply(id: string | null) {
			sending.error = null;
			replyTo = id;
		},
		reply() {
			const id = replyTo;
			if (!id) return Promise.resolve(false);
			const body = drafts[id] ?? '';
			return mutate(async () => {
				await api.commentReply(id, { body });
				discard([id]);
			}, sending);
		},
		remove(id?: string) {
			if (!id && !validSelection()) return Promise.resolve(false);
			return mutate(async () => {
				const ids = id ? [id] : selected;
				const { count } = await (id ? api.commentDelete(id) : api.commentBatchDelete({ ids }));
				result = { kind: 'deleted', count };
				discard(ids);
			});
		},
		approve: () => batch('approved'),
		reject: () => batch('spam'),
		spamSource: (id: string) =>
			mutate(async () => {
				result = { kind: 'spam', ...(await api.commentSourceSpam(id)) };
			}),
	};
}
