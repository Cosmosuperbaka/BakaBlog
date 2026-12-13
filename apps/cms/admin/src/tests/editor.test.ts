import type { Post } from '@bakablog/contract';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, createClient } from '../lib/api.ts';
import { postEditor } from '../lib/post-editor.svelte.ts';

const time = '2026-01-01T00:00:00Z';
const original: Post = {
	id: 'post',
	title: '标题',
	slug: 'first',
	channel: 'life',
	body: '原文',
	tags: [],
	series: null,
	cover: null,
	summary: '',
	pinned: false,
	canonicalUrl: null,
	commentsEnabled: true,
	status: 'draft',
	scheduledAt: null,
	scheduledBy: null,
	publishedAt: null,
	contentUpdatedAt: time,
	previousSlugs: [],
	deletedAt: null,
	createdAt: time,
	updatedAt: time,
};

afterEach(() => {
	vi.useRealTimers();
});

it('停顿后只新建一次；新建中继续输入不丢字，下一轮只补差异', async () => {
	vi.useFakeTimers();
	const created = vi.fn();
	const gate = Promise.withResolvers<Post>();
	const api = createClient();
	api.postCreate = vi.fn(() => gate.promise);
	api.postGet = vi.fn(async () => original);
	api.postUpdate = vi.fn(async (id, data) => ({ ...original, id, body: data.body ?? '' }));
	const editor = postEditor(api, null, created);
	editor.form.title = '标题';
	editor.changed();
	await vi.advanceTimersByTimeAsync(900);
	editor.form.body = '原文';
	editor.changed();
	expect(editor.status).toBe('pending');
	await vi.advanceTimersByTimeAsync(999);
	expect(api.postCreate).not.toHaveBeenCalled();
	await vi.advanceTimersByTimeAsync(1);
	expect(editor.status).toBe('saving');
	editor.form.body = '继续输入';
	editor.changed();
	await vi.advanceTimersByTimeAsync(1000);
	expect(api.postCreate).toHaveBeenCalledTimes(1);
	gate.resolve(original);
	await vi.runAllTimersAsync();
	expect(created).toHaveBeenCalledExactlyOnceWith('post');
	expect(editor.form.body).toBe('继续输入');
	expect(editor.status).toBe('idle');
	expect(api.postUpdate).toHaveBeenCalledExactlyOnceWith('post', { body: '继续输入' });
	expect(editor.form.slug).toBe('first');
	expect(editor.needsConfirmation).toBe(false);
});

it('保存失败保留草稿并阻止发布，重试成功；离页取消定时器', async () => {
	vi.useFakeTimers();
	const api = createClient();
	api.postGet = vi.fn(async () => original);
	api.postUpdate = vi
		.fn<typeof api.postUpdate>()
		.mockRejectedValueOnce(new ApiError(400, 'invalid_input', '失败', { title: '无效' }))
		.mockResolvedValueOnce({ ...original, title: '新版' });
	api.postPublish = vi.fn();
	const editor = postEditor(api, 'post', vi.fn());
	await editor.load();
	editor.form.title = '新版';
	expect(await editor.publish()).toBe(false);
	expect(api.postPublish).not.toHaveBeenCalled();
	expect(editor.status).toBe('failed');
	expect(editor.saving.fields.title).toBe('无效');
	expect(editor.needsConfirmation).toBe(true);
	await editor.save();
	expect(editor.status).toBe('idle');
	editor.form.body = '离开';
	editor.changed();
	editor.dispose();
	await vi.runAllTimersAsync();
	expect(api.postUpdate).toHaveBeenCalledTimes(2);
});

it.each([true, false])('同时间戳也能发现冲突，暂停自动保存，保留本地=%s', async (local) => {
	vi.useFakeTimers();
	const other = { ...original, body: '远端' };
	const api = createClient();
	api.postGet = vi
		.fn<typeof api.postGet>()
		.mockResolvedValueOnce(original)
		.mockResolvedValue(other);
	api.postUpdate = vi.fn(async () => ({ ...original, body: '本地' }));
	const editor = postEditor(api, original.id, vi.fn());
	await editor.load();
	editor.form.body = '本地';
	await editor.save();
	expect(editor.status).toBe('conflict');
	expect(editor.remote).toEqual(other);
	editor.changed();
	await vi.runAllTimersAsync();
	expect(api.postUpdate).not.toHaveBeenCalled();
	editor.resolve(local);
	await vi.runAllTimersAsync();
	expect(editor.form.body).toBe(local ? '本地' : '远端');
	expect(api.postUpdate).toHaveBeenCalledTimes(local ? 1 : 0);
	expect(editor.status).toBe('idle');
});

it('发布前检查区分有行号与全局问题，编辑后不沿用旧结果', async () => {
	const api = createClient();
	api.postGet = async () => original;
	api.postCheck = async () => ({
		stats: { words: 2, images: 1, readingMinutes: 1 },
		issues: [
			{ level: 'error', code: 'media-missing', line: 2, message: '缺图' },
			{ level: 'hint', code: 'summary', line: null, message: '无摘要' },
		],
	});
	const editor = postEditor(api, original.id, vi.fn());
	await editor.load();
	await editor.inspect();
	expect(editor.issues.map((issue) => issue.label)).toEqual(['第 2 行：缺图', '无摘要']);
	editor.form.body = '新正文';
	editor.changed();
	expect(editor.issues).toEqual([]);
	editor.dispose();
});
