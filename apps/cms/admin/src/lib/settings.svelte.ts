import type { About, TokenScope } from '@bakablog/contract';
import { ApiError, type Client } from './api.ts';
import { Collection, Task, toTimestamp } from './state.svelte.ts';

/** 读取与保存各记各的结果：保存失败后重试只能再存一次，不能变成重新读取，那会冲掉填好的表单。 */
function settings<Value>(read: () => Promise<Value>, update: (value: Value) => Promise<Value>) {
	const loading = new Task();
	const saving = new Task();
	let form = $state<Value | null>(null);
	/** 服务端存着的内容，放弃修改时回到它。 */
	let source: Value | null = null;
	let saved = $state<string | null>(null);
	function fill(value: Value) {
		source = value;
		form = structuredClone(value);
	}
	return {
		loading,
		saving,
		get form() {
			return form;
		},
		get saved() {
			return saved !== null && saved === JSON.stringify(form);
		},
		load: () =>
			loading.run(async () => {
				fill(await read());
				saved = null;
			}),
		save: () =>
			saving.run(async () => {
				if (!form) return;
				saved = null;
				fill(await update(form));
				saved = JSON.stringify(form);
			}),
		reset() {
			saving.error = null;
			if (source) fill(source);
		},
	};
}

export function siteSettings(api: Client) {
	const site = settings(api.siteSettingsGet, api.siteSettingsUpdate);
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
	return settings(api.deploySettingsGet, api.deploySettingsUpdate);
}

export function writingGuide(api: Client) {
	return settings(api.writingGuideGet, ({ conventions }) =>
		api.writingGuideUpdate({ conventions }),
	);
}

/**
 * 关于页：保存带上打开时的序号。别处（多半是 Agent）先改过时保留手上的正文，
 * 由站主决定重新载入，还是以最新序号覆盖。
 */
export function aboutPage(api: Client) {
	const loading = new Task();
	const saving = new Task();
	let form = $state<Pick<About, 'body'> | null>(null);
	let source = $state.raw<About | null>(null);
	let saved = $state<string | null>(null);
	let conflict = $state<number | null>(null);
	function fill(about: About) {
		source = about;
		form = { body: about.body };
		conflict = null;
	}
	function write(expectedVersion: number) {
		return saving.run(async () => {
			if (!form) return;
			const { body } = form;
			saved = null;
			try {
				const result = await api.aboutUpdate({ body, expectedVersion });
				// 请求途中接着写的字留在表单里，仍算未保存。
				if (form.body === body) fill(result);
				else {
					source = result;
					conflict = null;
				}
				saved = body;
			} catch (error) {
				if (error instanceof ApiError && error.code === 'conflict' && error.version !== undefined)
					conflict = error.version;
				throw error;
			}
		});
	}
	return {
		loading,
		saving,
		get form() {
			return form;
		},
		get dirty() {
			return !!form && form.body !== source?.body;
		},
		get saved() {
			return saved !== null && saved === form?.body;
		},
		get updatedAt() {
			return source?.updatedAt ?? null;
		},
		get conflict() {
			return conflict !== null;
		},
		load: () =>
			loading.run(async () => {
				fill(await api.aboutGet());
				saving.error = null;
				saved = null;
			}),
		reset() {
			saving.error = null;
			if (source) fill(source);
		},
		save: () => (source ? write(source.version) : Promise.resolve(false)),
		overwrite: () => (conflict === null ? Promise.resolve(false) : write(conflict)),
	};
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
		remove: (id: string) =>
			action.run(async () => {
				dismiss();
				await api.tokenDelete(id);
				await list.load();
			}),
	};
}
