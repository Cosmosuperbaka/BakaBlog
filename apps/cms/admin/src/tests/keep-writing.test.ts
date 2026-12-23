// @vitest-environment svelte-client
import type { Post } from '@bakablog/contract';
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { ApiError, createClient } from '../lib/api.ts';
import { postEditor } from '../lib/post-editor.svelte.ts';
import { original, published, site } from './post.ts';
import { localBackups } from './storage.ts';
import { watchEditor } from './watch.svelte.ts';

/** 写着的时候不管服务端在忙什么、连不连得上，已经敲下的字都不能丢。 */
let backups: ReturnType<typeof localBackups>;
beforeEach(() => {
	backups = localBackups();
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

const offline = () => new ApiError(0, 'network', '网络请求失败');

/** 照页面的用法打开：输入会触发自动保存。 */
async function open(current: Post | null) {
	const api = createClient();
	api.siteSettingsGet = vi.fn(async () => site);
	api.postGet = vi.fn(async () => current ?? original);
	api.postUpdate = vi.fn(async (_id, { expectedVersion, ...patch }) => ({
		...(current ?? original),
		...patch,
		version: expectedVersion + 1,
	}));
	const events = { created: vi.fn(), counted: vi.fn() };
	const editor = postEditor(api, current?.id ?? null, events);
	onTestFinished(watchEditor(editor));
	await editor.load();
	flushSync();
	const type = (patch: Partial<typeof editor.form>) => {
		Object.assign(editor.form, patch);
		flushSync();
	};
	return { api, editor, events, type };
}

describe('动作途中', () => {
	const results = {
		publish: { ...published, version: 2 },
		schedule: { ...original, version: 2, status: 'scheduled' },
	} as const;

	it.each(['publish', 'schedule'] as const)('%s 途中写的字留着，不和自己抢序号', async (name) => {
		const { api, editor, events, type } = await open(original);
		const gate = Promise.withResolvers<Post>();
		api.postPublish = vi.fn(() => gate.promise);
		api.postSchedule = vi.fn(() => gate.promise);
		editor.at = '2027-01-01T00:00';
		const work = editor[name]();
		await vi.advanceTimersByTimeAsync(0);
		type({ body: '途中写的' });
		await vi.advanceTimersByTimeAsync(3000);
		expect(await editor.save()).toBe(false);
		expect(api.postUpdate).not.toHaveBeenCalled();

		gate.resolve(results[name]);
		expect(await work).toBe(true);
		expect(events.counted).toHaveBeenCalledOnce();
		expect(editor.form.body).toBe('途中写的');
		await vi.advanceTimersByTimeAsync(1000);
		if (name === 'publish') {
			// 已经公开，途中写的只留在本机，等明确更新。
			expect(editor.status).toBe('unpublished');
			expect(api.postUpdate).not.toHaveBeenCalled();
			expect(backups.onlyBackup()).toMatchObject({
				version: 2,
				base: { body: '原文' },
				form: { body: '途中写的' },
			});
		} else {
			expect(api.postUpdate).toHaveBeenCalledExactlyOnceWith('post', {
				expectedVersion: 2,
				body: '途中写的',
			});
			expect(editor.status).toBe('idle');
			expect(backups.data.size).toBe(0);
		}
	});

	it('动作没成，途中写的字照常自动保存', async () => {
		const { api, editor, events, type } = await open(original);
		const gate = Promise.withResolvers<Post>();
		api.postPublish = vi.fn(() => gate.promise);
		const work = editor.publish();
		await vi.advanceTimersByTimeAsync(0);
		type({ body: '途中写的' });
		await vi.advanceTimersByTimeAsync(3000);
		gate.reject(new ApiError(500, 'internal', '服务器出错'));
		expect(await work).toBe(false);
		expect(events.counted).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1000);
		expect(api.postUpdate).toHaveBeenCalledExactlyOnceWith('post', {
			expectedVersion: 1,
			body: '途中写的',
		});
	});

	it('发布前先存；存的途中又写了字，仍发布按下时的内容，之后的字留在本机', async () => {
		const { api, editor, type } = await open(original);
		const saving = Promise.withResolvers<Post>();
		api.postUpdate = vi.fn(() => saving.promise);
		api.postPublish = vi.fn(async () => ({ ...published, version: 3, body: '按下时' }));
		type({ body: '按下时' });
		const work = editor.publish();
		type({ body: '按下时，又写了' });
		saving.resolve({ ...original, version: 2, body: '按下时' });
		expect(await work).toBe(true);
		expect(api.postPublish).toHaveBeenCalledExactlyOnceWith('post', { expectedVersion: 2 });
		expect(editor.status).toBe('unpublished');
		expect(editor.form.body).toBe('按下时，又写了');
	});

	it('重新发布时本机还有旧备份：途中写了字就先不问，两份都在', async () => {
		const first = await open(published);
		first.type({ body: '旧备份' });
		first.editor.dispose();
		const old = backups.onlyKey();

		const { api, editor, type } = await open({ ...original, version: 5 });
		editor.skipBackups();
		const gate = Promise.withResolvers<Post>();
		api.postPublish = vi.fn(() => gate.promise);
		const work = editor.publish();
		await vi.advanceTimersByTimeAsync(0);
		type({ body: '途中写的' });
		gate.resolve({ ...published, version: 6 });
		await work;
		expect(editor.backups).toEqual([]);
		expect(editor.form.body).toBe('途中写的');
		expect(backups.data.has(old)).toBe(true);
		expect([...backups.data.values()].map((raw) => JSON.parse(raw).form.body).sort()).toEqual(
			['旧备份', '途中写的'].sort(),
		);
	});

	it('检查途中改过字，旧的行号不再显示', async () => {
		const { api, editor, type } = await open(original);
		const gate = Promise.withResolvers<Awaited<ReturnType<typeof api.postCheck>>>();
		api.postCheck = vi.fn(() => gate.promise);
		const work = editor.inspect();
		await vi.advanceTimersByTimeAsync(0);
		type({ body: '第一行\n原文' });
		gate.resolve({
			stats: { words: 2, images: 0, readingMinutes: 1 },
			issues: [{ level: 'error', code: 'media-missing', line: 1, message: '缺图' }],
		});
		await work;
		expect(editor.check).toBeNull();
	});
});

it('标题末尾的空格不被返回值吃掉，也不算没保存', async () => {
	const { api, editor, type } = await open(original);
	api.postUpdate = vi.fn(async (_id, { expectedVersion, title }) => ({
		...original,
		title: title?.trim() ?? '',
		version: expectedVersion + 1,
	}));
	type({ title: 'hello ' });
	await vi.advanceTimersByTimeAsync(1000);
	expect(editor.form.title).toBe('hello ');
	expect(editor.status).toBe('idle');
	await vi.advanceTimersByTimeAsync(10_000);
	expect(api.postUpdate).toHaveBeenCalledOnce();
	type({ title: 'hello world' });
	await vi.advanceTimersByTimeAsync(1000);
	expect(api.postUpdate).toHaveBeenLastCalledWith('post', {
		expectedVersion: 2,
		title: 'hello world',
	});
});

describe('还没写标题的新文章', () => {
	it('先存在本机，下次新建时可以接着写，写上标题就建成', async () => {
		const first = await open(null);
		first.api.postCreate = vi.fn();
		first.type({ body: '先写正文' });
		expect(first.editor.status).toBe('untitled');
		await vi.advanceTimersByTimeAsync(1000);
		expect(first.api.postCreate).not.toHaveBeenCalled();
		expect(first.editor.saving.error).toBeNull();
		expect(backups.onlyBackup()).toMatchObject({ version: null, form: { body: '先写正文' } });
		first.editor.dispose();

		const { api, editor, events, type } = await open(null);
		expect(editor.status).toBe('recoverable');
		expect(editor.backups).toMatchObject([
			{ version: null, title: '', fields: { local: ['body'] } },
		]);
		expect(editor.recoverBackup(backups.onlyKey())).toBe(true);
		api.postCreate = vi.fn(async (input) => ({
			...original,
			title: input.title,
			body: input.body,
		}));
		type({ title: '补上标题' });
		await vi.advanceTimersByTimeAsync(1000);
		expect(api.postCreate).toHaveBeenCalledOnce();
		expect(events.created).toHaveBeenCalledExactlyOnceWith('post');
		expect(events.counted).toHaveBeenCalledOnce();
		expect(editor.form).toMatchObject({ title: '补上标题', body: '先写正文' });
		expect(editor.status).toBe('idle');
		expect(backups.data.size).toBe(0);
	});

	it('建成途中关掉页面，之后写的字留在这篇文章名下', async () => {
		const { api, editor, events, type } = await open(null);
		const gate = Promise.withResolvers<Post>();
		api.postCreate = vi.fn(() => gate.promise);
		type({ title: '标题' });
		await vi.advanceTimersByTimeAsync(1000);
		type({ body: '还在写' });
		editor.dispose();
		gate.resolve({ ...original, body: '' });
		await vi.advanceTimersByTimeAsync(0);
		expect(events.created).not.toHaveBeenCalled();
		expect(backups.onlyKey()).toMatch(/^bakablog:backup:post:/);
		expect(backups.onlyBackup()).toMatchObject({ version: 1, form: { body: '还在写' } });
	});

	it('清空旧草稿的标题重写时不报错，写好再存', async () => {
		const { api, editor, type } = await open(original);
		type({ title: '' });
		await vi.advanceTimersByTimeAsync(1000);
		expect(editor.status).toBe('untitled');
		expect(editor.saving.error).toBeNull();
		expect(api.postUpdate).not.toHaveBeenCalled();
		type({ title: '新标题' });
		await vi.advanceTimersByTimeAsync(1000);
		expect(api.postUpdate).toHaveBeenCalledExactlyOnceWith('post', {
			expectedVersion: 1,
			title: '新标题',
		});
		expect(backups.data.size).toBe(0);
	});
});

describe('连不上服务器', () => {
	it.each([
		['隔一会儿自己再试', () => vi.advanceTimersByTimeAsync(15_000)],
		['网络一恢复就补存', () => vi.advanceTimersByTimeAsync(0)],
	])('草稿先在本机留底，%s', async (label, wait) => {
		const { api, editor, type } = await open(original);
		const update = vi.mocked(api.postUpdate);
		update.mockRejectedValueOnce(offline());
		type({ body: '断网时写的' });
		await vi.advanceTimersByTimeAsync(1000);
		expect(editor.status).toBe('failed');
		expect(backups.onlyBackup()).toMatchObject({ version: 1, form: { body: '断网时写的' } });
		if (label.startsWith('网络')) editor.autosave();
		await wait();
		expect(update).toHaveBeenCalledTimes(2);
		expect(editor.status).toBe('idle');
		expect(backups.data.size).toBe(0);
	});

	it('没连上就关了页面，下次打开能恢复；恢复后照常自动保存', async () => {
		const first = await open(original);
		vi.mocked(first.api.postUpdate).mockRejectedValue(offline());
		first.type({ body: '断网时写的' });
		await vi.advanceTimersByTimeAsync(1000);
		first.editor.dispose();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(first.api.postUpdate).toHaveBeenCalledOnce();

		const { api, editor } = await open(original);
		expect(editor.status).toBe('recoverable');
		expect(editor.recoverBackup(backups.onlyKey())).toBe(true);
		flushSync();
		await vi.advanceTimersByTimeAsync(1000);
		expect(api.postUpdate).toHaveBeenCalledExactlyOnceWith('post', {
			expectedVersion: 1,
			body: '断网时写的',
		});
		expect(backups.data.size).toBe(0);
	});

	it('内容不合规不会反复重发，已发布的不会自己公开', async () => {
		const invalid = await open(original);
		vi.mocked(invalid.api.postUpdate).mockRejectedValue(new ApiError(400, 'invalid_input', '不行'));
		invalid.type({ slug: '不 合规' });
		await vi.advanceTimersByTimeAsync(60_000);
		expect(invalid.api.postUpdate).toHaveBeenCalledOnce();

		const live = await open({ ...published, id: 'live' });
		vi.mocked(live.api.postUpdate).mockRejectedValue(offline());
		live.type({ body: '改线上' });
		expect(await live.editor.updatePublished()).toBe(false);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(live.api.postUpdate).toHaveBeenCalledOnce();
	});
});
