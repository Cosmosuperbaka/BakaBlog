import {
	type Post,
	type PostCheck,
	type PostCreate,
	type PostRevision,
	type PostRevisionSummary,
	postUpdateSchema,
} from '@bakablog/contract';
import { untrack } from 'svelte';
import { ApiError, type Client } from './api.ts';
import { type Schedule, schedule, Task, toTimestamp } from './state.svelte.ts';

type Draft = Pick<Post, keyof PostCreate>;
const keys = postUpdateSchema.keyof().options;
function draft(post?: Post): Draft {
	if (post)
		return structuredClone(Object.fromEntries(keys.map((key) => [key, post[key]]))) as Draft;
	return {
		commentsEnabled: true,
		slug: '',
		title: '',
		summary: '',
		channel: 'life',
		tags: [],
		series: null,
		cover: null,
		body: '',
		pinned: false,
		canonicalUrl: null,
	};
}

function diff(before: Draft, after: Draft) {
	return Object.fromEntries(
		keys
			.filter((key) => {
				const value = after[key];
				return typeof value === 'object' && value !== null
					? JSON.stringify(before[key]) !== JSON.stringify(value)
					: before[key] !== value;
			})
			.map((key) => [key, after[key]]),
	);
}

export function postEditor(
	api: Client,
	initialId: string | null,
	created: (id: string) => void,
	later: Schedule = schedule,
) {
	const loading = new Task();
	const saving = new Task();
	const action = new Task();
	const history = new Task();
	let post = $state.raw<Post | null>(null);
	let remote = $state.raw<Post | null>(null);
	let form = $state(draft());
	let baseline = $state.raw(draft());
	let revisions = $state.raw<PostRevisionSummary[]>([]);
	let revision = $state.raw<PostRevision | null>(null);
	let restoredId = $state<string | null>(null);
	let check = $state.raw<PostCheck | null>(null);
	let at = $state('');
	let timer: (() => void) | undefined;
	let pending: Promise<boolean> | null = null;
	let disposed = false;
	const changes = $derived(diff(baseline, form));
	const dirty = $derived(Object.keys(changes).length > 0);
	const issues = $derived(
		check?.issues.map((issue) => ({
			...issue,
			label: `${issue.line === null ? '' : `第 ${issue.line} 行：`}${issue.message}`,
		})) ?? [],
	);

	function accept(next: Post, sent?: Draft) {
		const edits = sent ? diff(sent, form) : {};
		post = next;
		baseline = draft(next);
		form = Object.assign(draft(next), edits);
		remote = null;
		check = null;
		saving.error = null;
	}
	function load() {
		return loading.run(async () => {
			if (initialId) accept(await api.postGet(initialId));
		});
	}
	async function verify(current: Post) {
		const latest = await api.postGet(current.id);
		if (JSON.stringify(latest) !== JSON.stringify(current)) {
			remote = latest;
			throw new ApiError(409, 'conflict', '其他位置已修改文章，请对照后选择版本');
		}
	}
	function changed() {
		timer?.();
		check = null;
		if (!dirty && !remote && post) saving.error = null;
		if (!dirty || remote || disposed) return;
		timer = later(() => {
			void save();
		}, 1000);
	}
	function watch() {
		$effect(() => {
			void changes;
			untrack(changed);
		});
	}
	function snapshot() {
		return $state.snapshot(form);
	}
	async function persist() {
		const sent = snapshot();
		if (!post) {
			const { slug, ...data } = sent;
			const next = await api.postCreate(slug ? sent : data);
			accept(next, sent);
			if (!disposed) created(next.id);
		} else {
			await verify(post);
			if (disposed) return;
			accept(await api.postUpdate(post.id, diff(baseline, sent)), sent);
		}
	}
	async function save(): Promise<boolean> {
		timer?.();
		if (disposed || remote || (initialId && !post)) return false;
		if (pending) {
			if (!(await pending)) return false;
			return dirty ? save() : true;
		}
		if (!dirty && post) return true;
		pending = saving.run(persist).finally(() => {
			pending = null;
		});
		return pending;
	}
	async function perform(operation: (current: Post) => Promise<Post | undefined>) {
		let completed = false;
		await action.run(async () => {
			if (!(await save()) || !post || disposed || dirty) return;
			await verify(post);
			if (disposed || dirty) return;
			const result = await operation(post);
			if (result) accept(result);
			completed = true;
		});
		return completed;
	}
	function resolve(useLocal: boolean) {
		if (!remote) return;
		const local = snapshot();
		accept(remote);
		action.error = null;
		if (useLocal) {
			form = local;
			changed();
		}
	}
	function listRevisions(id = post?.id) {
		if (!id) return;
		return history.latest(
			() => api.postRevisionList(id),
			({ items }) => {
				revisions = items;
				if (!items.some((item) => item.id === revision?.id)) revision = null;
			},
		);
	}
	return {
		loading,
		saving,
		action,
		history,
		load,
		save,
		watch,
		changed,
		resolve,
		listRevisions,
		get form() {
			return form;
		},
		get post() {
			return post;
		},
		get remote() {
			return remote;
		},
		get dirty() {
			return dirty;
		},
		get needsConfirmation() {
			return dirty || saving.busy || action.busy;
		},
		get status() {
			if (remote) return 'conflict';
			if (saving.busy) return 'saving';
			if (saving.error) return 'failed';
			return dirty ? 'pending' : 'idle';
		},
		get at() {
			return at;
		},
		set at(value) {
			at = value;
		},
		get check() {
			return check;
		},
		get issues() {
			return issues;
		},
		get revision() {
			return revision;
		},
		get revisions() {
			return revisions;
		},
		get restoredId() {
			return restoredId;
		},
		publish: () => perform(({ id }) => api.postPublish(id)),
		unpublish: () => perform(({ id }) => api.postUnpublish(id)),
		schedule: () => perform(({ id }) => api.postSchedule(id, { at: toTimestamp(at) })),
		inspect: () =>
			perform(async ({ id }) => {
				check = await api.postCheck(id);
				return undefined;
			}),
		view(revisionId: string) {
			const id = post?.id;
			if (id)
				return history.latest(
					() => api.postRevisionGet(id, revisionId),
					(value) => {
						revision = value;
					},
				);
		},
		restore(revisionId: string) {
			return perform(async ({ id }) => {
				restoredId = null;
				const next = await api.postRevisionRestore(id, revisionId);
				restoredId = revisionId;
				await listRevisions(id);
				return next;
			});
		},
		pause() {
			disposed = true;
			timer?.();
		},
		resume() {
			disposed = false;
			changed();
		},
		dispose() {
			disposed = true;
			timer?.();
		},
	};
}
