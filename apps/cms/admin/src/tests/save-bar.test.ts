// @vitest-environment happy-dom

import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import SaveBar from '../components/system/SaveBar.svelte';
import { confirmation } from '../components/ui/overlays.svelte.ts';
import { ApiError, createClient } from '../lib/api.ts';
import { hasUnsaved } from '../lib/leave-guard.svelte.ts';
import { writingGuide } from '../lib/settings.svelte.ts';
import { motionStage, resetStage } from './motion-stage.ts';

const guide = (version: number, conventions: string) => ({
	version,
	conventions,
	syntax: '',
	categories: ['生活'],
	tags: [],
});
let app: ReturnType<typeof mount> | undefined;
beforeEach(() => {
	motionStage();
});
afterEach(async () => {
	if (app) await unmount(app);
	app = undefined;
	resetStage();
});

async function open() {
	const api = createClient();
	const read = vi.fn(async () => guide(1, '原文'));
	api.writingGuideGet = read;
	const model = writingGuide(api);
	await model.load();
	const onsaved = vi.fn();
	app = mount(SaveBar, { target: document.body, props: { what: '写作约定', model, onsaved } });
	flushSync();
	const press = (label: string) => {
		const button = [...document.querySelectorAll('button')].find((node) =>
			node.textContent.includes(label),
		);
		if (!button) throw new Error(`没有「${label}」`);
		button.click();
		flushSync();
	};
	const type = (text: string) => {
		if (model.form) model.form.conventions = text;
		flushSync();
	};
	const said = () => document.querySelector('.dock')?.textContent.replace(/\s+/g, ' ') ?? '';
	return { api, read, model, onsaved, press, type, said };
}

it('改过才提醒离页，存好、放弃与拆下之后都不再提醒', async () => {
	const { api, model, onsaved, press, type, said } = await open();
	expect([hasUnsaved(), said()]).toEqual([false, expect.stringContaining('没有未保存的修改')]);
	type('改过');
	expect([hasUnsaved(), said()]).toEqual([true, expect.stringContaining('有未保存的修改')]);
	api.writingGuideUpdate = vi.fn(async () => guide(2, '改过'));
	press('保存');
	await vi.waitFor(() => expect(said()).toContain('已保存'));
	expect(onsaved).toHaveBeenCalledOnce();
	expect(hasUnsaved()).toBe(false);
	type('又改');
	press('放弃修改');
	confirmation.current?.settle(false);
	await Promise.resolve();
	expect(model.form?.conventions).toBe('又改');
	press('放弃修改');
	confirmation.current?.settle(true);
	await vi.waitFor(() => expect(model.form?.conventions).toBe('改过'));
	type('再改');
	expect(hasUnsaved()).toBe(true);
	if (app) await unmount(app);
	app = undefined;
	expect(hasUnsaved()).toBe(false);
});

it('别处先改过时就在保存条上说，手上的字还在，可以覆盖，也可以确认后重新载入', async () => {
	const { api, read, model, onsaved, press, type, said } = await open();
	const update = vi.fn<typeof api.writingGuideUpdate>(async () => {
		throw new ApiError(409, 'conflict', '已在别处修改，请重新载入', {}, 7);
	});
	api.writingGuideUpdate = update;
	type('我的');
	press('保存');
	await vi.waitFor(() => expect(said()).toContain('写作约定在别处被改过'));
	// 按「重试」只会再撞一次，这时不给。
	expect(said()).not.toContain('重试');
	expect(model.form?.conventions).toBe('我的');
	expect(onsaved).not.toHaveBeenCalled();
	update.mockImplementationOnce(async () => guide(8, '我的'));
	press('用我的覆盖');
	await vi.waitFor(() => expect(said()).toContain('已保存'));
	expect(update).toHaveBeenLastCalledWith({ conventions: '我的', expectedVersion: 7 });
	expect(onsaved).toHaveBeenCalledOnce();
	expect(model.conflict).toBe(false);

	type('又写了一句');
	press('保存');
	await vi.waitFor(() => expect(model.conflict).toBe(true));
	flushSync();
	read.mockImplementationOnce(async () => guide(9, '对方的'));
	press('重新载入');
	expect(confirmation.current?.title).toBe('载入最新的内容？');
	expect(read).toHaveBeenCalledOnce();
	confirmation.current?.settle(true);
	await vi.waitFor(() => expect(model.form?.conventions).toBe('对方的'));
	expect([model.conflict, model.dirty]).toEqual([false, false]);
});
