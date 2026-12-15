// @vitest-environment happy-dom

import { flushSync, mount, tick, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import { confirmation } from '../components/ui/overlays.svelte.ts';
import { ApiError } from '../lib/api.ts';
import { api } from '../lib/app.ts';
import Pages from '../pages/Pages.svelte';

vi.mock('../lib/app.ts', async () => ({ api: (await import('../lib/api.ts')).createClient() }));

const settle = async () => {
	flushSync();
	await new Promise((resolve) => setTimeout(resolve, 30));
	flushSync();
	await tick();
};
const page = (id: string, sort: number) => ({
	id,
	version: 1,
	title: id,
	slug: id,
	body: '正文',
	sort,
	showInNav: true,
	createdAt: '2026-01-01T00:00:00Z',
	updatedAt: '2026-01-01T00:00:00Z',
});

it('列表上排序遇到冲突，用列表自己的说法，重新载入不弹丢弃输入的确认', async () => {
	api.pageList = vi.fn().mockResolvedValue({ items: [page('a', 1), page('b', 2)] });
	api.postList = vi.fn().mockResolvedValue({ items: [], total: 0 });
	api.mediaList = vi.fn().mockResolvedValue({ items: [], total: 0 });
	api.pageUpdate = vi.fn().mockRejectedValue(new ApiError(409, 'conflict', '版本已过期', {}, 9));
	const app = mount(Pages, { target: document.body });
	await settle();
	// 表单里先打开一项新输入，重新载入列表不该碰它，也不该为此询问。
	const title = document.querySelector<HTMLInputElement>('input[name="title"]');
	expect(title).not.toBeNull();
	if (title) {
		title.value = '没保存的标题';
		title.dispatchEvent(new Event('input', { bubbles: true }));
	}
	document.querySelector<HTMLButtonElement>('button[data-move="a:down"]')?.click();
	await settle();
	const notice = document.body.textContent ?? '';
	expect(notice).toContain('刚才的操作没有生效');
	expect(notice).not.toContain('你的输入还留在表单里');
	const reload = [...document.querySelectorAll('button')].find(
		(button) => button.textContent?.trim() === '重新载入',
	);
	expect(reload).toBeTruthy();
	vi.mocked(api.pageList).mockClear();
	reload?.click();
	await settle();
	expect(confirmation.current).toBeNull();
	expect(api.pageList).toHaveBeenCalledTimes(1);
	if (title) expect(title.value).toBe('没保存的标题');
	unmount(app);
});
