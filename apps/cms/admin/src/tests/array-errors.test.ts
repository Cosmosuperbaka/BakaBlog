// @vitest-environment happy-dom

import type { Media } from '@bakablog/contract';
import { flushSync, mount, tick, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import MediaPicker from '../components/media/MediaPicker.svelte';
import { ApiError } from '../lib/api.ts';
import { api } from '../lib/app.ts';
import { noteImageMax } from '../lib/limits.ts';
import { Task } from '../lib/state.svelte.ts';
import FeedbackFixture from './fixtures/FeedbackFixture.svelte';
import NotesFixture from './fixtures/NotesFixture.svelte';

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

it('字段上限取自契约', () => {
	expect(noteImageMax).toBe(9);
});

it('短记配图超过上限时，整体错误显示在配图下面，而不是被收起的提示条吞掉', async () => {
	api.noteList = vi.fn().mockResolvedValue({ items: [], total: 0 });
	api.mediaList = vi.fn().mockResolvedValue({ items: [], total: 0 });
	let model: ReturnType<typeof import('../lib/catalog.svelte.ts').notes> | undefined;
	const app = mount(NotesFixture, {
		target: document.body,
		props: { onmodel: (value) => (model = value) },
	});
	await settle();
	if (!model) throw new Error('模型没有创建');
	model.edit.form.body = '一句话';
	for (let i = 0; i < 10; i++) model.edit.form.images.push({ mediaId: id(i), alt: '图' });
	await settle();
	expect(await model.edit.save()).toBe(false);
	await settle();
	const message = model.edit.action.fields.images;
	expect(message).toBeTruthy();
	const alerts = [...document.querySelectorAll('p.error[role="alert"]')].map((node) =>
		node.textContent?.trim(),
	);
	expect(alerts).toContain(message);
	unmount(app);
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

it('选图对话框多选到上限后，其余图不能再选', async () => {
	api.mediaList = vi.fn().mockResolvedValue({ items: [media(1), media(2), media(3)], total: 3 });
	const onpick = vi.fn();
	const app = mount(MediaPicker, {
		target: document.body,
		props: { open: true, multiple: true, max: 2, onpick },
	});
	await settle();
	const cells = () => [...document.querySelectorAll<HTMLButtonElement>('button.cell')];
	expect(cells()).toHaveLength(3);
	for (const cell of cells()) cell.click();
	await settle();
	expect(cells().map((cell) => cell.getAttribute('aria-pressed'))).toEqual([
		'true',
		'true',
		'false',
	]);
	expect(cells()[2]?.getAttribute('aria-disabled')).toBe('true');
	expect(document.body.textContent).toContain('已经选满');
	cells()[0]?.click();
	await settle();
	expect(cells()[2]?.getAttribute('aria-disabled')).toBeNull();
	unmount(app);
});
