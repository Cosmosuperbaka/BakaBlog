import type { ContentPrecondition, FriendApplication, FriendInput } from '@bakablog/contract';
import { ApiError, type Client } from './api.ts';
import { listReorder } from './reorder.svelte.ts';
import { Collection, Task } from './state.svelte.ts';

type Entry = { id: string; version: number };
type CatalogList<Item> = { items: Item[]; load(): Promise<boolean>; error: ApiError | null };

export interface CatalogVersionConflict {
	version: number;
	title(noun: string): string;
	message: string;
	/** 重新载入是否会换掉表单里的输入；列表上的操作冲突只刷新列表，不碰表单。 */
	replacesForm: boolean;
	reload(): Promise<boolean>;
}

function editor<Item extends Entry, Form extends object>(
	list: CatalogList<Item>,
	blank: () => Form,
	create: (form: Form) => Promise<Item>,
	update: (id: string, form: Form & ContentPrecondition) => Promise<Item>,
	remove: (id: string) => Promise<void>,
	get?: (id: string) => Promise<Item>,
) {
	const action = new Task();
	// 表单只使用打开时的序号。刷新列表不能替旧表单接受新版本。
	let source = $state.raw<Item | null>(null);
	let form = $state(blank());
	let versionConflict = $state.raw<CatalogVersionConflict | null>(null);
	function reset() {
		source = null;
		form = blank();
		versionConflict = null;
		action.error = null;
	}
	function fill(item: Item) {
		const fields = Object.keys(blank()).map((key) => [key, item[key as keyof Item]]);
		form = structuredClone(Object.fromEntries(fields)) as Form;
		source = item;
	}
	function edit(item: Item) {
		return action.run(async () => {
			versionConflict = null;
			fill(get ? await get(item.id) : item);
		});
	}
	function refresh(target: Item | null) {
		return action.run(async () => {
			if (!(await list.load())) throw list.error ?? new ApiError(0, 'cancelled', '重新载入已取消');
			if (target && target === source) {
				const current = list.items.find(({ id }) => id === target.id) ?? (await get?.(target.id));
				if (!current) throw new ApiError(404, 'not_found', '这条内容已删除');
				fill(current);
			}
			versionConflict = null;
		});
	}
	function mutate(operation: () => Promise<unknown>, clear = false) {
		return action.run(async () => {
			versionConflict = null;
			try {
				await operation();
			} catch (error) {
				// 地址占用也返回冲突，只有写入版本过期才会带回当前序号。
				if (error instanceof ApiError && error.code === 'conflict' && error.version !== undefined) {
					// 保存与删除当前打开的这一项冲突时，旧输入还在表单里；列表上的发布、排序和删除别的项不碰表单。
					const target = clear ? source : null;
					versionConflict = {
						version: error.version,
						title: (noun) => `这个${noun}在别处被改过`,
						message: target
							? '你的输入还留在表单里，没有丢。想继续，先重新载入最新的内容，再把要改的地方改一遍。'
							: '刚才的操作没有生效。重新载入列表，看到最新的情况再操作；表单里的输入不受影响。',
						replacesForm: target !== null,
						reload: () => refresh(target),
					};
				}
				throw error;
			}
			if (clear) reset();
			await list.load();
		});
	}
	return {
		action,
		reset,
		edit,
		mutate,
		get versionConflict() {
			return versionConflict;
		},
		get id() {
			return source?.id ?? null;
		},
		get form() {
			return form;
		},
		save: () =>
			mutate(
				() =>
					source ? update(source.id, { ...form, expectedVersion: source.version }) : create(form),
				true,
			),
		remove: (target: string) => mutate(() => remove(target), target === source?.id),
	};
}

export function friends(api: Client) {
	const list = new Collection(api.friendList);
	const edit = editor(
		list,
		(): FriendInput => ({ name: '', url: '', avatarUrl: null, description: '', sort: 0 }),
		api.friendCreate,
		api.friendUpdate,
		api.friendDelete,
	);
	const order = listReorder(list, edit, ({ id, version, ...fields }, sort) =>
		api.friendUpdate(id, { ...fields, sort, expectedVersion: version }),
	);
	const applications = new Collection(api.friendApplicationList);
	const review = new Task();
	// 处理一条申请时只锁这一条，别的申请照常可点。
	let busy = $state<string | null>(null);
	function decide(application: FriendApplication, operation: (id: string) => Promise<unknown>) {
		busy = application.id;
		return review
			.run(async () => {
				await operation(application.id);
				await Promise.all([applications.load(), list.load()]);
			})
			.finally(() => {
				if (busy === application.id) busy = null;
			});
	}
	return {
		list,
		edit,
		order,
		applications,
		review,
		get busy() {
			return busy;
		},
		approve: (application: FriendApplication) => decide(application, api.friendApplicationApprove),
		reject: (application: FriendApplication) => decide(application, api.friendApplicationReject),
	};
}
