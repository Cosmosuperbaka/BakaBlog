// @vitest-environment happy-dom

import type { Media } from '@bakablog/contract';
import { flushSync, mount, tick, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import MediaPicker from '../components/media/MediaPicker.svelte';
import { ApiError } from '../lib/api.ts';
import { api } from '../lib/app.ts';
import { Task } from '../lib/state.svelte.ts';
import FeedbackFixture from './fixtures/FeedbackFixture.svelte';

vi.mock('../lib/app.ts', async () => ({ api: (await import('../lib/api.ts')).createClient() }));

const settle = async () => {
	flushSync();
	await new Promise((resolve) => setTimeout(resolve, 30));
	flushSync();
	await tick();
};
const id = (n: number) => `01J${String(n).padStart(23, '0')}`;
const media = (n: number): Media => ({
	id: id(n),
	filename: `${n}.png`,
	mime: 'image/png',
	size: 10,
	width: 1,
	height: 1,
	path: `/media/${id(n)}/${n}.png`,
	sha256: '0'.repeat(64),
	createdAt: '2026-01-01T00:00:00Z',
});

it('提示条只在有字段没有显示位置时才收起不了，并且只列出这些漏网的字段', async () => {
	const task = new Task();
	task.error = new ApiError(400, 'invalid_input', '请求有误', { title: '必填', ghost: '没有位置' });
	const app = mount(FeedbackFixture, { target: document.body, props: { task } });
	await settle();
	const located = [...document.querySelectorAll('button.locate code')].map(
		(node) => node.textContent,
	);
	expect(located).toEqual(['ghost']);
	task.error = new ApiError(400, 'invalid_input', '请求有误', { title: '必填' });
	await settle();
	expect(document.querySelector('button.locate')).toBeNull();
	unmount(app);
});

it('选图对话框点一张再确认，双击直接用', async () => {
	api.mediaList = vi.fn().mockResolvedValue({ items: [media(1), media(2)], total: 2 });
	const onpick = vi.fn();
	const app = mount(MediaPicker, { target: document.body, props: { open: true, onpick } });
	await settle();
	const cells = () => [...document.querySelectorAll<HTMLButtonElement>('button.cell')];
	const use = () =>
		[...document.querySelectorAll('button')].find((button) =>
			button.textContent?.includes('使用这张'),
		);
	expect(use()?.disabled).toBe(true);
	for (const cell of cells()) cell.click();
	await settle();
	expect(cells().map((cell) => cell.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
	use()?.click();
	expect(onpick).toHaveBeenLastCalledWith(media(2));
	cells()[0]?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
	expect(onpick).toHaveBeenLastCalledWith(media(1));
	unmount(app);
});
