import type { CommentStatus } from '@bakablog/contract';
import type { Client } from './api.ts';
import { PagedList, Task } from './state.svelte.ts';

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
		posts = (page.posts ?? []).map(({ id, title }) => ({
			value: id,
			label: title || '（无标题）',
		}));
		return page;
	});
	const action = new Task();
	let selected = $state<string[]>([]);
	let replyTo = $state<string | null>(null);
	let body = $state('');
	let result = $state<{ kind: 'deleted' | 'approved' | 'spam'; count: number } | null>(null);
	let owner = $state<'all' | 'guestbook' | 'post'>('all');
	let postId = $state('');
	function batch(status: 'approved' | 'spam') {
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
		list.filters.postId = owner === 'post' ? postId : undefined;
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
		set selected(value) {
			selected = value;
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
		selectAll(all: boolean) {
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
		remove: (id?: string) =>
			mutate(async () => {
				const response = id
					? await api.commentDelete(id)
					: await api.commentBatchDelete({ ids: selected });
				result = { kind: 'deleted', count: response.count };
			}),
		approve: () => batch('approved'),
		reject: () => batch('spam'),
		spamSource: (id: string) =>
			mutate(async () => {
				result = { kind: 'spam', ...(await api.commentSourceSpam(id)) };
			}),
	};
}
