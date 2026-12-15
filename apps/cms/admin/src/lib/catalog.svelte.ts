import type {
	Album,
	AlbumCreate,
	ContentPrecondition,
	FriendInput,
	Note,
	PageInput,
	ProjectInput,
} from '@bakablog/contract';
import { ApiError, type Client } from './api.ts';
import { listReorder } from './reorder.svelte.ts';
import { Collection, move, PagedList, Task } from './state.svelte.ts';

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

function publication(
	list: CatalogList<Entry>,
	mutate: (operation: () => Promise<unknown>) => Promise<boolean>,
	publish: (id: string, input: ContentPrecondition) => Promise<unknown>,
	unpublish: (id: string) => Promise<unknown>,
) {
	return (id: string, visible: boolean) => {
		const item = list.items.find((item) => item.id === id);
		if (!item) return Promise.resolve(false);
		return mutate(() => (visible ? publish(id, { expectedVersion: item.version }) : unpublish(id)));
	};
}

export function notes(api: Client) {
	const list = new PagedList(api.noteList);
	const edit = editor(
		list,
		(): Pick<Note, 'body' | 'images' | 'status'> => ({ body: '', images: [], status: 'draft' }),
		api.noteCreate,
		(id, { body, images, expectedVersion }) =>
			api.noteUpdate(id, { body, images, expectedVersion }),
		api.noteDelete,
		api.noteGet,
	);
	return {
		list,
		edit,
		publish: publication(list, edit.mutate, api.notePublish, api.noteUnpublish),
		addImage() {
			edit.form.images.push({ mediaId: '', alt: '' });
		},
		removeImage(index: number) {
			edit.form.images.splice(index, 1);
		},
		moveImage(from: number, to: number) {
			move(edit.form.images, from, to);
		},
	};
}

export function albums(api: Client) {
	const list = new PagedList(api.albumList);
	const edit = editor(
		list,
		(): Pick<Album, keyof AlbumCreate> => ({
			title: '',
			slug: '',
			description: '',
			place: '',
			period: '',
			cover: null,
			photos: [],
		}),
		({ slug, ...fields }) => api.albumCreate(slug ? { slug, ...fields } : fields),
		api.albumUpdate,
		api.albumDelete,
		api.albumGet,
	);
	return {
		list,
		edit,
		publish: publication(list, edit.mutate, api.albumPublish, api.albumUnpublish),
		addPhoto() {
			edit.form.photos.push({ mediaId: '', alt: '', caption: '' });
		},
		removePhoto(index: number) {
			edit.form.photos.splice(index, 1);
		},
		movePhoto(from: number, to: number) {
			move(edit.form.photos, from, to);
		},
	};
}

export function projects(api: Client) {
	const list = new Collection(api.projectList);
	const edit = editor(
		list,
		(): ProjectInput => ({
			name: '',
			summary: '',
			url: null,
			repo: null,
			cover: null,
			tags: [],
			state: 'active',
			year: null,
			sort: 0,
		}),
		api.projectCreate,
		api.projectUpdate,
		api.projectDelete,
	);
	const order = listReorder(list, edit, ({ id, version, ...fields }, sort) =>
		api.projectUpdate(id, { ...fields, sort, expectedVersion: version }),
	);
	return { list, edit, order };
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
	return { list, edit, order };
}

export function pages(api: Client) {
	const list = new Collection(api.pageList);
	const edit = editor(
		list,
		(): PageInput => ({ title: '', slug: '', body: '', sort: 0, showInNav: false }),
		api.pageCreate,
		api.pageUpdate,
		api.pageDelete,
		api.pageGet,
	);
	const order = listReorder(
		list,
		edit,
		({ id, version, createdAt: _created, updatedAt: _updated, ...fields }, sort) =>
			api.pageUpdate(id, { ...fields, sort, expectedVersion: version }),
	);
	return { list, edit, order };
}

export function tags(api: Client) {
	const list = new Collection(api.tagList);
	const action = new Task();
	const form = $state({ from: '', to: '' });
	let updated = $state<number | null>(null);
	return {
		list,
		action,
		form,
		get updated() {
			return updated;
		},
		remove: (tag: string) =>
			action.run(async () => {
				updated = null;
				updated = (await api.tagDelete({ tag })).updated;
				if (form.from === tag) form.from = form.to = '';
				await list.load();
			}),
		rename: () =>
			action.run(async () => {
				updated = null;
				updated = (await api.tagRename(form)).updated;
				form.from = form.to = '';
				await list.load();
			}),
	};
}
