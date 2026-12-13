import type { TokenScope } from '@bakablog/contract';
import type { Client } from './api.ts';
import { Collection, Task, toTimestamp } from './state.svelte.ts';

function settings<Value>(read: () => Promise<Value>, update: (value: Value) => Promise<Value>) {
	const task = new Task();
	let form = $state<Value | null>(null);
	let saved = $state<string | null>(null);
	return {
		task,
		get form() {
			return form;
		},
		get saved() {
			return saved !== null && saved === JSON.stringify(form);
		},
		load: () =>
			task.run(async () => {
				form = await read();
				saved = null;
			}),
		save: () =>
			task.run(async () => {
				if (!form) return;
				saved = null;
				form = await update(form);
				saved = JSON.stringify(form);
			}),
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
