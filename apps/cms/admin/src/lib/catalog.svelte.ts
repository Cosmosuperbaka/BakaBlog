import type {
	Album,
	AlbumCreate,
	FriendInput,
	Note,
	PageInput,
	ProjectInput,
} from '@bakablog/contract';
import type { Client } from './api.ts';
import { Collection, move, PagedList, Task } from './state.svelte.ts';

function editor<Item extends { id: string }, Form extends object>(
	list: { load: () => Promise<boolean> },
	blank: () => Form,
	create: (form: Form) => Promise<Item>,
	update: (id: string, form: Form) => Promise<Item>,
	remove: (id: string) => Promise<void>,
	get?: (id: string) => Promise<Item>,
) {
	const action = new Task();
	let id = $state<string | null>(null);
	let form = $state(blank());
	function reset() {
		id = null;
		form = blank();
		action.error = null;
	}
	function edit(item: Item) {
		return action.run(async () => {
			const source = get ? await get(item.id) : item;
			const fields = Object.keys(blank()).map((key) => [key, source[key as keyof Item]]);
			form = structuredClone(Object.fromEntries(fields)) as Form;
			id = source.id;
		});
	}
	function mutate(operation: () => Promise<unknown>, clear: boolean) {
		return action.run(async () => {
			await operation();
			if (clear) reset();
			await list.load();
		});
	}
	return {
		action,
		reset,
		edit,
		get id() {
			return id;
		},
		get form() {
			return form;
		},
		save: () => mutate(() => (id ? update(id, form) : create(form)), true),
		remove: (target: string) => mutate(() => remove(target), target === id),
	};
}

function publication(
	list: { load: () => Promise<boolean> },
	action: Task,
	publish: (id: string) => Promise<unknown>,
	unpublish: (id: string) => Promise<unknown>,
) {
	return (id: string, visible: boolean) =>
		action.run(async () => {
			await (visible ? publish : unpublish)(id);
			await list.load();
		});
}

export function notes(api: Client) {
	const list = new PagedList(api.noteList);
	const edit = editor(
		list,
		(): Pick<Note, 'body' | 'images' | 'status'> => ({ body: '', images: [], status: 'draft' }),
		api.noteCreate,
		(id, { body, images }) => api.noteUpdate(id, { body, images }),
		api.noteDelete,
	);
	return {
		list,
		edit,
		publish: publication(list, edit.action, api.notePublish, api.noteUnpublish),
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
		publish: publication(list, edit.action, api.albumPublish, api.albumUnpublish),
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
	return { list, edit };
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
	return { list, edit };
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
	return { list, edit };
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
