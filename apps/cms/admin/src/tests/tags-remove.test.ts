// @vitest-environment happy-dom

import { flushSync, mount, tick, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import { confirmation } from '../components/ui/overlays.svelte.ts';
import { ApiError } from '../lib/api.ts';
import { api } from '../lib/app.ts';
import Tags from '../pages/Tags.svelte';

vi.mock('../lib/app.ts', async () => ({ api: (await import('../lib/api.ts')).createClient() }));

const settle = async () => {
	flushSync();
	await new Promise((resolve) => setTimeout(resolve, 30));
	flushSync();
	await tick();
};

it('删除标签前重新读取失败，就显示错误并停下，不拿旧数字弹确认', async () => {
	api.tagList = vi
		.fn()
		.mockResolvedValueOnce({ items: [{ tag: '日记', count: 3 }] })
		.mockRejectedValueOnce(new ApiError(0, 'network', '连不上服务器'));
	api.tagDelete = vi.fn();
	const app = mount(Tags, { target: document.body });
	await settle();
	const remove = [...document.querySelectorAll('button')].find(
		(button) => button.textContent?.trim() === '删除',
	);
	expect(remove).toBeTruthy();
	remove?.click();
	await settle();
	expect(api.tagList).toHaveBeenCalledTimes(2);
	expect(confirmation.current).toBeNull();
	expect(api.tagDelete).not.toHaveBeenCalled();
	expect(document.body.textContent).toContain('连不上服务器');
	unmount(app);
});
