import type { SiteSettings, TokenScope } from '@bakablog/contract';
import { ApiError, type Client } from './api.ts';
import { Collection, Task, toTimestamp } from './state.svelte.ts';

/**
 * 一份设置的读取、修改与保存。current 是服务端存着的整份，form 是其中能改的部分。
 * 读取与保存各记各的结果：保存失败后重试只能再存一次，不能变成重新读取，那会冲掉填好的表单。
 * 保存带上打开时的序号。别处先改过时保留手上的内容，由站主决定重新载入，还是以最新序号覆盖。
 */
function settings<Saved extends { version: number }, Form>(
	read: () => Promise<Saved>,
	toForm: (saved: Saved) => Form,
	update: (form: Form, expectedVersion: number) => Promise<Saved>,
) {
	const loading = new Task();
	const saving = new Task();
	let current = $state.raw<Saved | null>(null);
	let form = $state<Form | null>(null);
	/** 最近一次存成的内容，写成字符串好比对。 */
	let saved = $state<string | null>(null);
	/** 别处先改过时，对方那一份的序号。 */
	let conflict = $state<number | null>(null);
	/** 下一次保存以哪一份为底。 */
	let expected = 0;
	const stored = $derived(current && JSON.stringify(toForm(current)));
	const written = $derived(form && JSON.stringify(form));
	function accept(value: Saved) {
		current = value;
		expected = value.version;
		conflict = null;
	}
	function fill(value: Saved) {
		accept(value);
		form = structuredClone(toForm(value));
	}
	function save() {
		return saving.run(async () => {
			if (!form) return;
			const sent = written;
			saved = null;
			try {
				const result = await update(form, expected);
				// 请求途中接着写的字留在表单里，仍算未保存。
				if (written === sent) {
					fill(result);
					saved = stored;
				} else {
					accept(result);
					saved = sent;
				}
			} catch (error) {
				conflict =
					error instanceof ApiError && error.code === 'conflict' ? (error.version ?? null) : null;
				throw error;
			}
		});
	}
	return {
		loading,
		saving,
		get current() {
			return current;
		},
		get form() {
			return form;
		},
		get dirty() {
			return written !== stored;
		},
		get saved() {
			return saved !== null && saved === written;
		},
		get conflict() {
			return conflict !== null;
		},
		load: () =>
			loading.run(async () => {
				fill(await read());
				saving.error = null;
				saved = null;
			}),
		/** 放弃修改，回到上次保存的内容。 */
		reset() {
			saving.error = null;
			if (current) fill(current);
		},
		save,
		/** 冲突时用手上的盖过去。 */
		overwrite() {
			expected = conflict ?? expected;
			return save();
		},
	};
}
export type Settings = ReturnType<typeof settings<{ version: number }, unknown>>;

/** 分类的一行。from 是改名前的名字，新加的没有。 */
export interface CategoryRow {
	name: string;
	from: string | null;
}

export function siteSettings(api: Client) {
	const site = settings(
		api.siteSettingsGet,
		({ version: _version, categories, ...rest }: SiteSettings) => ({
			...rest,
			categories: categories.map((name): CategoryRow => ({ name, from: name })),
		}),
		({ categories, ...rest }, expectedVersion) =>
			api.siteSettingsUpdate({
				...rest,
				expectedVersion,
				categories: categories.map(({ name }) => name),
				categoryRenames: Object.fromEntries(
					categories
						.map(({ name, from }) => [from, name.trim()] as const)
						.filter((row): row is [string, string] => !!row[0] && !!row[1] && row[0] !== row[1]),
				),
			}),
	);
	return {
		site,
		addLink() {
			site.form?.author.links.push({ label: '', url: '' });
		},
		removeLink(index: number) {
			site.form?.author.links.splice(index, 1);
		},
		analytics(enabled: boolean) {
			if (site.form)
				site.form.analytics = enabled ? { provider: 'umami', scriptUrl: '', siteId: '' } : null;
		},
	};
}

export function deploySettings(api: Client) {
	return settings(
		api.deploySettingsGet,
		({ version: _version, ...form }) => form,
		(form, expectedVersion) => api.deploySettingsUpdate({ ...form, expectedVersion }),
	);
}

/** 写作约定：能改的只有 conventions，其余是系统给出的事实。 */
export function writingGuide(api: Client) {
	return settings(
		api.writingGuideGet,
		({ conventions }) => ({ conventions }),
		(form, expectedVersion) => api.writingGuideUpdate({ ...form, expectedVersion }),
	);
}

export function aboutPage(api: Client) {
	return settings(
		api.aboutGet,
		({ body }) => ({ body }),
		(form, expectedVersion) => api.aboutUpdate({ ...form, expectedVersion }),
	);
}

export function tokens(api: Client) {
	const list = new Collection(api.tokenList);
	const action = new Task();
	const form = $state({ name: '', scopes: [] as TokenScope[], expiresAt: '' });
	let secret = $state<string | null>(null);
	function dismiss() {
		secret = null;
	}
	return {
		list,
		action,
		form,
		dismiss,
		get secret() {
			return secret;
		},
		create: () =>
			action.run(async () => {
				dismiss();
				const result = await api.tokenCreate({
					...form,
					expiresAt: form.expiresAt ? toTimestamp(form.expiresAt) : null,
				});
				secret = result.token;
				form.name = form.expiresAt = '';
				form.scopes = [];
				await list.load();
			}),
		/** 由它定时、还没发布的文章。吊销拦不住这些，动手前要先告诉站主；查不到时给 null。 */
		async waiting(name: string) {
			let found: string[] | null = null;
			await action.run(async () => {
				const { items } = await api.postList({ status: 'scheduled', limit: 100 });
				found = items.filter((post) => post.scheduledBy === name).map((post) => post.title);
			});
			return found as string[] | null;
		},
		remove: (id: string) =>
			action.run(async () => {
				dismiss();
				await api.tokenDelete(id);
				await list.load();
			}),
	};
}
