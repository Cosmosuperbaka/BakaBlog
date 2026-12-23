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
type SaveIntent = 'save' | 'updatePublished';
type Conflict = { base: Draft; intent: SaveIntent | Operation };
type Events = {
	/** 新文章存下了，地址要换成它自己的。 */
	created?: (id: string) => void;
	/** 篇数或没同步的改动变了，概况要重读。 */
	counted?: () => void;
};
const keys = postFormSchema.keyof().options;
/** 还没在服务端建过的文章没有编号，本机备份共用这个位置。 */
const unborn = 'new';
function draft(post?: Post): Draft {
	if (post)
		return structuredClone(Object.fromEntries(keys.map((key) => [key, post[key]]))) as Draft;
	return {
		commentsEnabled: true,
		slug: '',
		title: '',
		summary: '',
		category: '',
		tags: [],
		cover: null,
		body: '',
		canonicalUrl: null,
	};
}

/** 契约会去掉标题、摘要两头的空白。比较时先照样规整，刚敲下的空格才不会一直算作没保存。 */
function tidy(form: Draft, key: keyof Draft) {
	const value = form[key];
	const parsed = postFormSchema.shape[key].safeParse(value);
	return parsed.success ? parsed.data : value;
}

function changedKeys(before: Draft, after: Draft) {
	return keys.filter((key) => {
		const from = tidy(before, key);
		const to = tidy(after, key);
		return typeof to === 'object' && to !== null
			? JSON.stringify(from) !== JSON.stringify(to)
			: from !== to;
	});
}

function diff(before: Draft, after: Draft): Partial<Draft> {
	return Object.fromEntries(changedKeys(before, after).map((key) => [key, after[key]]));
}

function compare(base: Draft, mine: Draft, latest: Draft) {
	const local = changedKeys(base, mine);
	const remote = changedKeys(base, latest);
	const both = local.filter((key) => remote.includes(key));
	const different = changedKeys(latest, mine);
	return { local, remote, both, overwritten: both.filter((key) => different.includes(key)) };
}

export function postEditor(
	api: Client,
	initialId: string | null,
	events: Events = {},
	later: Schedule = schedule,
) {
	const loading = new Task();
	const saving = new Task();
	const action = new Task();
	const history = new Task();
	let post = $state.raw<Post | null>(null);
	let conflict = $state.raw<Conflict | null>(null);
	let remote = $state.raw<Post | null>(null);
	let candidates = $state.raw<PostBackup[]>([]);
	let backupWarning = $state<string | null>(null);
	let storageNotice = $state<string | null>(null);
	let storage = initialId ? undefined : openStorage(unborn);
	let form = $state(draft());
	let baseline = $state.raw(draft());
	let revisions = $state.raw<PostRevisionSummary[]>([]);
	let revision = $state.raw<PostRevision | null>(null);
	/** 当前要看的版本编号：读回来的已经不是它时就不显示。 */
	let wanted: string | undefined;
	let restoredId = $state<string | null>(null);
	let check = $state.raw<PostCheck | null>(null);
	let at = $state('');
	/** 站点设置里的分类，供下拉选择。 */
	let categories = $state.raw<string[]>([]);
	let timer: (() => void) | undefined;
	let pending: Promise<boolean> | null = null;
	let autosaving = false;
	let disposed = false;
	const changes = $derived(changedKeys(baseline, form));
	const dirty = $derived(changes.length > 0);
	/** 没有标题服务端不收，自动保存先存本机。 */
	const untitled = $derived(!form.title.trim());
	const conflictFields = $derived(conflict && remote && compare(conflict.base, form, remote));
	const backups = $derived(
		candidates.map(({ key, version, savedAt, base, form }) => ({
			key,
			version,
			savedAt,
			title: form.title.trim(),
			fields: compare(base, form, baseline),
		})),
	);
	const issues = $derived(
		check?.issues.map((issue) => ({
			...issue,
			label: `${issue.line === null ? '' : `第 ${issue.line} 行：`}${issue.message}`,
		})) ?? [],
	);

	function openStorage(id: string) {
		return postBackup(id, (message) => {
			backupWarning = message;
		});
	}
	function accept(next: Post, edits: Partial<Draft> = {}) {
		if (post?.id !== next.id) storage = openStorage(next.id);
		const mine = snapshot();
		post = next;
		conflict = null;
		// 已经和服务端对齐，别的标签页动过哪份备份不再要紧。
		storageNotice = null;
		baseline = draft(next);
		const latest = draft(next);
		// 只差两头空白的字段留着本地写法，正在打的空格不会被返回值冲掉。
		const stale = changedKeys(latest, mine);
		const kept = Object.fromEntries(
			keys.filter((key) => !stale.includes(key)).map((key) => [key, mine[key]]),
		);
		form = Object.assign(latest, kept, edits);
		remote = null;
		check = null;
		saving.error = null;
	}
	function onStorage(event: StorageEvent) {
		if (!storage?.observe(event)) return;
		storageNotice =
			event.newValue === null
				? '另一标签页删除了这篇文章的本地备份。'
				: '另一标签页更改了这篇文章的本地备份。';
		if (candidates.length) candidates = storage.read();
	}
	function discardBackup(key: string) {
		const backup = candidates.find((item) => item.key === key);
		if (!backup || !storage || disposed) return false;
		const removed = storage.discard(backup);
		candidates = storage.read();
		return removed;
	}
	function recoverBackup(key: string) {
		const backup = candidates.find((item) => item.key === key);
		if (!backup || !storage || disposed) return false;
		if (!storage.unchanged(backup)) {
			candidates = storage.read();
			return false;
		}
		form = Object.assign(structuredClone(baseline), diff(backup.base, backup.form));
		candidates = [];
		// 先保住本实例的副本。写入失败或原件已变化时，保留原件。
		if (!dirty || flushBackup()) storage.discard(backup);
		return true;
	}
	function load() {
		return loading.run(async () => {
			const [site, existing] = await Promise.all([
				api.siteSettingsGet(),
				initialId ? api.postGet(initialId) : null,
			]);
			categories = site.categories;
			// 新文章默认归到第一个分类；基线一起改，才不算作改动。
			const [first] = categories;
			if (existing) accept(existing);
			else if (first) {
				baseline = { ...baseline, category: first };
				form.category = first;
			}
			// 读取途中已经动笔的，不拿旧备份打断；它们留到下次打开再问。
			if (!dirty) candidates = storage?.read() ?? [];
		});
	}
	function loadRemote() {
		const id = post?.id;
		if (!id || !conflict || remote) return;
		return loading.run(async () => {
			const latest = await api.postGet(id);
			if (!dirty && typeof conflict?.intent !== 'function') {
				accept(latest);
				storage?.clear();
			} else remote = latest;
		});
	}
	// 只有带序号的 409 才需要取回对方的内容。地址占用等错误仍按原样显示。
	async function conditional(
		current: Post,
		operation: Operation,
		intent: SaveIntent | Operation = operation,
	) {
		const base = baseline;
		try {
			return await operation(current);
		} catch (error) {
			if (
				error instanceof ApiError &&
				error.status === 409 &&
				error.code === 'conflict' &&
				error.version !== undefined
			) {
				conflict = { base, intent };
				flushBackup();
				await loadRemote();
				if (!conflict) return;
			}
			throw error;
		}
	}
	/** 有改动就在本机留底，没有就清掉。旧备份还等着处理时不动，免得又多出一份。 */
	function flushBackup() {
		if (!storage || candidates.length) return false;
		return dirty ? storage.write(post?.version ?? null, baseline, snapshot()) : storage.clear();
	}
	function changed() {
		timer?.();
		check = null;
		if (!dirty && !conflict) saving.error = null;
		if (disposed || candidates.length) return;
		if (dirty) timer = later(autosave, 1000);
		else storage?.clear();
	}
	/** 停笔之后：能存到服务端的存过去，要等人决定的、服务端不收的先存本机。 */
	function autosave() {
		if (conflict || untitled || post?.status === 'published') flushBackup();
		// 发布、定时、撤回途中先不存，免得两次写入撞上同一个序号；动作结束后会再排一次。
		else if (!action.busy) {
			autosaving = true;
			void save().finally(() => {
				autosaving = false;
			});
		}
	}
	/** 断过之后接着用（网络恢复、重新登录）：没读出来的先读，没存上的马上补存。 */
	async function resume() {
		if (loading.error) await load();
		if (dirty) autosave();
	}
	/** 没存上的在本机留底；连不上服务器时隔一会儿自己再试，不等人发现。 */
	function rescue() {
		flushBackup();
		const { code, status = 0 } = saving.error ?? {};
		const unreachable = code === 'network' || status >= 500;
		if (unreachable && !disposed && post?.status !== 'published') timer = later(autosave, 15_000);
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
	async function persist(intent: SaveIntent) {
		const sent = snapshot();
		if (!post) {
			const { slug, ...data } = sent;
			const next = await api.postCreate(slug ? sent : data);
			storage?.clear();
			accept(next, diff(sent, snapshot()));
			if (!disposed) events.created?.(next.id);
			events.counted?.();
		} else {
			if (post.status === 'published') flushBackup();
			const patch = diff(baseline, sent);
			const result = await conditional(
				post,
				({ id, version }) => api.postUpdate(id, { ...patch, expectedVersion: version }),
				intent,
			);
			if (!result) return false;
			accept(result, diff(sent, snapshot()));
			if (result.status === 'published') events.counted?.();
		}
		settle();
		return true;
	}
	/** 写入回来时手上可能还有新写的字：不会再自动保存的在本机留底，其余的底稿用不着了。 */
	function settle() {
		if (dirty && (disposed || post?.status === 'published')) flushBackup();
		else storage?.clear();
	}
	async function save(intent: SaveIntent = 'save'): Promise<boolean> {
		if (disposed || conflict || candidates.length || (initialId && !post)) return false;
		if (post?.status === 'published' && intent !== 'updatePublished') return !dirty && !pending;
		timer?.();
		if (pending) {
			if (!(await pending)) return false;
			return dirty ? save(intent) : true;
		}
		if (!dirty && post) return true;
		let completed = false;
		pending = saving
			.run(async () => {
				completed = await persist(intent);
			})
			.then(() => {
				if (!completed) rescue();
				return completed;
			})
			.finally(() => {
				pending = null;
			});
		return pending;
	}
	async function perform(operation: Operation, versioned = true) {
		let completed = false;
		await action.run(async () => {
			if (!(await save()) || !post || disposed) return;
			const before = post;
			// 服务端此刻的内容就是基线；请求途中写下的字按它算出来，接到返回的文章上。
			const base = baseline;
			const result = versioned ? await conditional(before, operation) : await operation(before);
			if (result) {
				accept(result, diff(base, snapshot()));
				events.counted?.();
				settle();
				// 途中写了字就先不问旧备份：恢复它们会把刚写的冲掉。旧的还在，下次打开再问。
				if (!dirty && result.status === 'published' && before.status !== 'published')
					candidates = storage?.read() ?? [];
			}
			completed = true;
		});
		// 途中写了字就当作刚改过：停下的自动保存接着排，对不上行号的检查结果作废。
		// 保存本身就没过的不重来，免得错误提示闪一下又出现。
		if (dirty && !disposed && !saving.error) changed();
		return completed;
	}
	async function resolve(useLocal: boolean) {
		if (disposed || saving.busy || action.busy || !remote || !conflict) return false;
		const { base, intent } = conflict;
		const latest = remote;
		accept(latest, useLocal ? diff(base, snapshot()) : {});
		action.error = null;
		if (!dirty) storage?.clear();
		if (!useLocal) return true;
		if (typeof intent === 'function') return perform(intent);
		if (!dirty) return true;
		// 处理自动保存冲突的选择不能代替用户确认公开。
		if (latest.status === 'published' && intent !== 'updatePublished') {
			flushBackup();
			return true;
		}
		return save(intent);
	}
	/** 关上编辑页：没存上的在本机留底，之后不再写服务端。 */
	function dispose() {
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
		save: () => (action.busy ? Promise.resolve(false) : save()),
		updatePublished: () =>
			post?.status === 'published' && dirty && !saving.busy && !action.busy
				? save('updatePublished')
				: Promise.resolve(false),
		autosave,
		resume,
		flushBackup,
		onStorage,
		discardBackup,
		recoverBackup,
		skipBackups() {
			candidates = [];
		},
		get backups() {
			return backups;
		},
		get backupWarning() {
			return backupWarning ?? storageNotice;
		},
		get conflictFields() {
			return conflictFields;
		},
		get canRetry() {
			return !!remote && typeof conflict?.intent === 'function';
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
		get categories() {
			return categories;
		},
		get remote() {
			return remote;
		},
		get dirty() {
			return dirty;
		},
		/** 正在进行的保存是自动触发的，不是站主按的。 */
		get autosaving() {
			return autosaving;
		},
		get needsConfirmation() {
			return dirty || saving.busy || action.busy;
		},
		get status() {
			if (conflict) return 'conflict';
			if (candidates.length) return 'recoverable';
			if (saving.busy) return 'saving';
			if (saving.error) return 'failed';
			if (!dirty) return 'idle';
			if (post?.status === 'published') return 'unpublished';
			return untitled ? 'untitled' : 'pending';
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
		unpublish: () => perform(({ id }) => api.postUnpublish(id), false),
		releaseSlug: (slug: string) => perform(({ id }) => api.postSlugRelease(id, slug), false),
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
			}, false),
		/** 看某个历史版本；不给编号就是都不看。 */
		view(revisionId?: string) {
			const id = post?.id;
			wanted = revisionId;
			if (!revisionId) revision = null;
			else if (id)
				return history.latest(
					() => api.postRevisionGet(id, revisionId),
					(value) => {
						if (value.id === wanted) revision = value;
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
		dispose,
	};
}
