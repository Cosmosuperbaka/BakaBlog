import {
	type PostForm as Draft,
	type Post,
	type PostCheck,
	type PostRevision,
	type PostRevisionSummary,
	postFormSchema,
} from '@bakablog/contract';
import { untrack } from 'svelte';
import { ApiError, type Client } from './api.ts';
import { type PostBackup, postBackup } from './post-backup.ts';
import { type Schedule, schedule, Task, toTimestamp } from './state.svelte.ts';

type Operation = (current: Post) => Promise<Post | undefined>;
const keys = postFormSchema.keyof().options;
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
	let conflict = $state(false);
	let remote = $state.raw<Post | null>(null);
	let backup = $state.raw<PostBackup | null>(null);
	let backupWarning = $state<string | null>(null);
	let storage: ReturnType<typeof postBackup> | undefined;
	let retry: Operation | undefined;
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
		if (next.status === 'published' && post?.status !== 'published') {
			storage = postBackup(next.id, (message) => {
				backupWarning = message;
			});
		}
		post = next;
		conflict = false;
		baseline = draft(next);
		form = Object.assign(draft(next), edits);
		remote = null;
		check = null;
		saving.error = null;
	}
	function open(next: Post) {
		accept(next);
		if (next.status !== 'published') return;
		backup = storage?.read() ?? null;
		if (backup && backup.version !== next.version) {
			conflict = true;
			remote = next;
		}
	}
	function load() {
		return loading.run(async () => {
			if (initialId) open(await api.postGet(initialId));
		});
	}
	function loadRemote() {
		const id = post?.id;
		if (!id || !conflict || remote) return;
		return loading.run(async () => {
			remote = await api.postGet(id);
		});
	}
	// 只有带序号的 409 才需要取回对方的内容。地址占用等错误仍按原样显示。
	async function conditional(current: Post, operation: Operation, repeat = false) {
		try {
			return await operation(current);
		} catch (error) {
			if (
				error instanceof ApiError &&
				error.status === 409 &&
				error.code === 'conflict' &&
				error.version !== undefined
			) {
				conflict = true;
				retry = repeat ? operation : undefined;
				timer?.();
				await loadRemote();
			}
			throw error;
		}
	}
	function flushBackup() {
		if (post?.status !== 'published' || backup) return;
		if (dirty) storage?.write(post.version, snapshot());
		else storage?.clear();
	}
	function changed() {
		timer?.();
		check = null;
		if (!dirty && !conflict && post) saving.error = null;
		if (disposed || backup) return;
		if (post?.status === 'published') {
			if (dirty) timer = later(flushBackup, 1000);
			else storage?.clear();
			return;
		}
		if (!dirty || conflict) return;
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
			flushBackup();
			const patch = diff(baseline, sent);
			const result = await conditional(post, ({ id, version }) =>
				api.postUpdate(id, { ...patch, expectedVersion: version }),
			);
			if (result) {
				accept(result, sent);
				if (result.status === 'published') flushBackup();
				else storage?.clear();
			}
		}
	}
	async function save(allowPublished = false): Promise<boolean> {
		if (disposed || conflict || backup || (initialId && !post)) return false;
		if (post?.status === 'published' && !allowPublished) return !dirty && !pending;
		timer?.();
		if (pending) {
			if (!(await pending)) return false;
			return dirty ? save(allowPublished) : true;
		}
		if (!dirty && post) return true;
		pending = saving.run(persist).finally(() => {
			pending = null;
		});
		return pending;
	}
	async function perform(operation: Operation) {
		let completed = false;
		await action.run(async () => {
			if (!(await save()) || !post || disposed || dirty) return;
			const result = await conditional(post, operation, true);
			if (result) {
				if (result.status === 'published' && post.status !== 'published') open(result);
				else accept(result);
			}
			completed = true;
		});
		return completed;
	}
	async function resolve(useLocal: boolean) {
		const latest = remote ?? post;
		if (disposed || saving.busy || action.busy) return false;
		if (!latest || (!remote && !backup)) return false;
		const recovered = backup;
		const local = recovered?.form ?? snapshot();
		const operation = retry;
		retry = undefined;
		backup = null;
		accept(latest);
		action.error = null;
		if (!useLocal) {
			storage?.clear();
			return true;
		}
		if (recovered) {
			form = local;
			flushBackup();
			return true;
		}
		if (operation) return perform(operation);
		form = local;
		return save(true);
	}
	function pause() {
		disposed = true;
		timer?.();
		flushBackup();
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
		loadRemote,
		saving,
		action,
		history,
		load,
		save: () => save(),
		updatePublished: () =>
			post?.status === 'published' && dirty && !saving.busy ? save(true) : Promise.resolve(false),
		flushBackup,
		get backup() {
			return backup;
		},
		get backupWarning() {
			return backupWarning;
		},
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
			if (conflict) return 'conflict';
			if (backup) return 'recoverable';
			if (saving.busy) return 'saving';
			if (saving.error) return 'failed';
			if (dirty && post?.status === 'published') return 'unpublished';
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
		publish: () => perform(({ id, version }) => api.postPublish(id, { expectedVersion: version })),
		unpublish: () => perform(({ id }) => api.postUnpublish(id)),
		schedule: () => {
			const scheduled = at;
			return perform(({ id, version }) =>
				api.postSchedule(id, { at: toTimestamp(scheduled), expectedVersion: version }),
			);
		},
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
			return perform(async ({ id, version }) => {
				restoredId = null;
				const next = await api.postRevisionRestore(id, revisionId, { expectedVersion: version });
				restoredId = revisionId;
				await listRevisions(id);
				return next;
			});
		},
		pause,
		resume() {
			disposed = false;
			changed();
		},
		dispose: pause,
	};
}
