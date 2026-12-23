// @vitest-environment happy-dom

import type { DeployRecord } from '@bakablog/contract';
import { type Component, flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Sidebar from '../components/shell/Sidebar.svelte';
import { toaster } from '../components/ui/overlays.svelte.ts';
import { ApiError } from '../lib/api.ts';
import { api } from '../lib/app.ts';
import Deploy from '../pages/Deploy.svelte';
import { motionStage, resetStage } from './motion-stage.ts';

vi.mock('../lib/app.ts', async () => {
	const { deployments, overview } = await import('../lib/operations.svelte.ts');
	const api = Object.assign((await import('../lib/api.ts')).createClient(), {
		stats: async () => null,
		deployList: async () => ({ items: [], total: 0 }),
		deploySettingsGet: async () => ({ version: 1, hookUrl: null, autoDeploy: false }),
	});
	const summary = overview(api);
	return {
		api,
		admin: {
			summary,
			deploy: deployments(api, summary),
			readerOrigin: null,
			auth: { busy: false },
		},
	};
});

let app: ReturnType<typeof mount>;
beforeEach(() => {
	motionStage();
	vi.stubGlobal('matchMedia', () => new EventTarget());
	toaster.items.splice(0);
});
afterEach(async () => {
	await unmount(app);
	resetStage();
});

it.each([
	['侧栏', Sidebar],
	['部署页', Deploy],
])('%s里按下重新构建：平台收下、拒绝、请求没送到都有说法', async (_, entry) => {
	app = mount(entry as Component<Record<string, unknown>>, {
		target: document.body,
		props: { current: null },
	});
	const press = async (reply: Partial<DeployRecord> | Error) => {
		api.deployTrigger = vi.fn(async () => {
			if (reply instanceof Error) throw reply;
			return reply as DeployRecord;
		});
		const button = [...document.querySelectorAll('button')].find((node) =>
			node.textContent.includes('重新构建前台'),
		);
		await vi.waitFor(() => expect(button?.disabled).toBe(false));
		button?.click();
		await vi.waitFor(() => expect(api.deployTrigger).toHaveBeenCalledOnce());
		await vi.waitFor(() => expect(button?.disabled).toBe(false));
		flushSync();
	};
	await press({ ok: true });
	expect(toaster.items.at(-1)).toMatchObject({ tone: 'ok', message: '平台已接受，正在构建' });
	await press({ ok: false, httpStatus: 502, message: '平台那边出了错，稍后再试' });
	expect(toaster.items.at(-1)).toMatchObject({
		tone: 'danger',
		message: '重新构建没有成功：平台那边出了错，稍后再试（502）',
	});
	await press(new ApiError(0, 'internal', '连不上后台'));
	expect(toaster.items).toHaveLength(2);
	expect(document.querySelector('[role="alert"]')?.textContent).toContain('连不上后台');
});
