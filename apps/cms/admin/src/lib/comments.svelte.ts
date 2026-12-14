import type { CommentListItem, CommentStatus } from '@bakablog/contract';
import type { Client } from './api.ts';
import { PagedList, Task } from './state.svelte.ts';

export function canReply(item: CommentListItem) {
	return (
		item.status === 'approved' &&
		!item.isOwner &&
		item.floor !== null &&
		(item.postId === null || item.postStatus === 'published')
	);
}

export function pendingCount(api: Client) {
	let count = $state<number | null>(null);
	const task = new Task();
	return {
		task,
		get count() {
			return count;
		},
		load: () =>
			task.latest(api.commentPendingCount, (value) => {
				count = value.count;
			}),
	};
}

export function comments(api: Client, badge: ReturnType<typeof pendingCount>) {
	let posts = $state.raw<{ value: string; label: string }[]>([]);
	let request = 0;
	const list = new PagedList(async (query?: Parameters<Client['commentList']>[0]) => {
		const current = ++request;
		const page = await api.commentList(query);
		if (current !== request) return page;
		selected = [];
		posts = (page.posts ?? []).map(({ id, title }) => ({
			value: id,
			label: title || '（无标题）',
		}));
		return page;
	});
	const action = new Task();
	let selected = $state.raw<string[]>([]);
	let replyTo = $state<string | null>(null);
	let body = $state('');
	let result = $state<{ kind: 'deleted' | 'approved' | 'spam'; count: number } | null>(null);
	let owner = $state<'all' | 'guestbook' | 'post'>('all');
	let postId = $state('');
	function locked() {
		return list.busy || action.busy;
	}
	function validSelection() {
		if (locked() || !selected.length) return false;
		const page = new Set(list.items.map(({ id }) => id));
		return selected.every((id) => page.has(id));
	}
	function batch(status: 'approved' | 'spam') {
		if (!validSelection()) return Promise.resolve(false);
		return mutate(async () => {
			result = { kind: status, ...(await api.commentBatchStatus({ ids: selected, status })) };
		});
	}
	function reset() {
		selected = [];
		replyTo = null;
		body = '';
	}
	function apply() {
		reset();
		result = null;
		list.filters.guestbook = owner === 'guestbook' ? 'true' : undefined;
		// 还没选定文章时保留下拉框的选择，查询不限来源。
		list.filters.postId = owner === 'post' && postId ? postId : undefined;
		return list.apply();
	}
	function mutate(change: () => Promise<unknown>) {
		return action.run(async () => {
			result = null;
			await change();
			reset();
			await Promise.all([list.load(), badge.load()]);
		});
	}
	return {
		list,
		action,
		apply,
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
		get body() {
			return body;
		},
		set body(value) {
			body = value;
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
			reset();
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
			mutate(() => api.commentStatus(id, { status })),
		startReply(id: string | null) {
			body = '';
			replyTo = id;
		},
		reply() {
			const id = replyTo;
			if (id) return mutate(() => api.commentReply(id, { body }));
		},
		remove(id?: string) {
			if (!id && !validSelection()) return Promise.resolve(false);
			return mutate(async () => {
				const response = id
					? await api.commentDelete(id)
					: await api.commentBatchDelete({ ids: selected });
				result = { kind: 'deleted', count: response.count };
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
