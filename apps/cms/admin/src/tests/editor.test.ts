import type { Post } from '@bakablog/contract';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, createClient } from '../lib/api.ts';
import { postEditor } from '../lib/post-editor.svelte.ts';
import { localBackups } from './storage.ts';

const time = '2026-01-01T00:00:00Z';
const original: Post = {
	id: 'post',
	version: 1,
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
	vi.unstubAllGlobals();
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
	expect(api.postUpdate).toHaveBeenCalledExactlyOnceWith('post', {
		expectedVersion: 1,
		body: '继续输入',
	});
	expect(editor.form.slug).toBe('first');
	expect(api.postGet).not.toHaveBeenCalled();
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
	const other = { ...original, version: 2, body: '远端' };
	const api = createClient();
	api.postGet = vi
		.fn<typeof api.postGet>()
		.mockResolvedValueOnce(original)
		.mockResolvedValue(other);
	api.postUpdate = vi
		.fn<typeof api.postUpdate>()
		.mockRejectedValueOnce(new ApiError(409, 'conflict', '冲突', {}, 2))
		.mockResolvedValue({ ...original, version: 3, body: '本地' });
	const editor = postEditor(api, original.id, vi.fn());
	await editor.load();
	editor.form.body = '本地';
	await editor.save();
	expect(editor.status).toBe('conflict');
	expect(editor.remote).toEqual(other);
	editor.changed();
	await vi.runAllTimersAsync();
	expect(api.postUpdate).toHaveBeenCalledExactlyOnceWith('post', {
		expectedVersion: 1,
		body: '本地',
	});
	await editor.resolve(local);
	if (local)
		expect(api.postUpdate).toHaveBeenLastCalledWith('post', { expectedVersion: 2, body: '本地' });
	await vi.runAllTimersAsync();
	expect(editor.form.body).toBe(local ? '本地' : '远端');
	expect(api.postUpdate).toHaveBeenCalledTimes(local ? 2 : 1);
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

const published: Post = { ...original, version: 4, status: 'published', publishedAt: time };
const key = 'bakablog:published:post';
function setup(current = published) {
	vi.useFakeTimers();
	const api = createClient();
	api.postGet = vi.fn(async () => current);
	api.postUpdate = vi.fn(async (id, input) => {
		const { expectedVersion, ...patch } = input;
		return { ...current, ...patch, id, version: expectedVersion + 1 };
	});
	const editor = postEditor(api, current.id, vi.fn());
	return { api, editor };
}

it('定时中的文章照常自动保存，不读写本地备份', async () => {
	const { storage } = localBackups();
	const { api, editor } = setup({
		...original,
		status: 'scheduled',
		scheduledAt: time,
		scheduledBy: '站主',
	});
	await editor.load();
	editor.form.title = '改期前';
	editor.changed();
	await vi.advanceTimersByTimeAsync(1000);
	expect(api.postUpdate).toHaveBeenCalledExactlyOnceWith(original.id, {
		expectedVersion: 1,
		title: '改期前',
	});
	expect(api.postGet).toHaveBeenCalledTimes(1);
	expect(storage.setItem).not.toHaveBeenCalled();
	expect(editor.status).toBe('idle');
});

it('已发布只在停顿一秒后按文章备份，保存、检查和状态动作不能暗中提交', async () => {
	const { data, storage } = localBackups();
	const { api, editor } = setup();
	api.postCheck = vi.fn();
	api.postUnpublish = vi.fn();
	api.postPublish = vi.fn();
	api.postRevisionRestore = vi.fn();
	await editor.load();
	editor.form.body = '未完成';
	editor.changed();
	await vi.advanceTimersByTimeAsync(800);
	editor.form.tags.push('新标签');
	editor.changed();
	await vi.advanceTimersByTimeAsync(999);
	expect(data.size).toBe(0);
	await vi.advanceTimersByTimeAsync(1);
	expect(editor.status).toBe('unpublished');
	expect(editor.needsConfirmation).toBe(true);
	expect(storage.setItem).toHaveBeenCalledTimes(1);
	expect(JSON.parse(data.get(key) ?? '')).toEqual({ version: 4, form: editor.form });
	for (const operation of [
		editor.save,
		editor.inspect,
		editor.unpublish,
		editor.publish,
		() => editor.restore('rev'),
	])
		expect(await operation()).toBe(false);
	await vi.runAllTimersAsync();
	expect(api.postGet).toHaveBeenCalledTimes(1);
	for (const method of [
		api.postCheck,
		api.postUnpublish,
		api.postPublish,
		api.postRevisionRestore,
		api.postUpdate,
	])
		expect(method).not.toHaveBeenCalled();
	expect(await editor.updatePublished()).toBe(true);
	expect(api.postUpdate).toHaveBeenCalledExactlyOnceWith('post', {
		expectedVersion: 4,
		body: '未完成',
		tags: ['新标签'],
	});
	expect(editor.post?.version).toBe(5);
	expect(data.size).toBe(0);
	expect(editor.needsConfirmation).toBe(false);
});

it.each([4, 5])('打开本地备份，服务端序号 %i，恢复只改本地，明确更新才公开', async (version) => {
	const { data } = localBackups();
	const first = setup().editor;
	await first.load();
	first.form.body = '手稿';
	first.changed();
	first.dispose();
	const { api, editor } = setup({ ...published, version, body: '线上' });
	await editor.load();
	expect(editor.status).toBe(version === 4 ? 'recoverable' : 'conflict');
	expect(editor.backup?.version).toBe(4);
	expect(editor.remote?.version).toBe(version === 4 ? undefined : 5);
	expect(editor.form.body).toBe('线上');
	editor.changed();
	expect(data.has(key)).toBe(true);
	expect(await editor.resolve(true)).toBe(true);
	expect(editor.status).toBe('unpublished');
	expect(editor.form.body).toBe('手稿');
	editor.changed();
	await vi.runAllTimersAsync();
	expect(JSON.parse(data.get(key) ?? '').version).toBe(version);
	expect(api.postUpdate).not.toHaveBeenCalled();
	await editor.updatePublished();
	expect(api.postUpdate).toHaveBeenCalledExactlyOnceWith('post', {
		expectedVersion: version,
		body: '手稿',
	});
	expect(data.has(key)).toBe(false);
});

it.each([4, 5])('服务端序号 %i，丢弃备份只清理本篇', async (version) => {
	const { data } = localBackups();
	const first = setup().editor;
	await first.load();
	first.form.title = '离页';
	first.flushBackup();
	data.set('bakablog:published:other', '其他文章');
	const { api, editor } = setup({ ...published, version });
	await editor.load();
	await editor.resolve(false);
	expect(editor.status).toBe('idle');
	expect(editor.form.title).toBe(published.title);
	expect([...data.values()]).toEqual(['其他文章']);
	expect(api.postUpdate).not.toHaveBeenCalled();
});

it.each(['{', '{"version":4,"form":{"title":"缺少字段"}}', '{"version":-1,"form":{}}'])(
	'损坏的备份 %s 被丢弃并提示',
	async (raw) => {
		const { data } = localBackups();
		data.set(key, raw);
		const { editor } = setup();
		await editor.load();
		expect(editor.backupWarning).toContain('已丢弃');
		expect(data.has(key)).toBe(false);
		expect(editor.form.body).toBe(published.body);
	},
);

it('无效表单和存储失败均提示，保留上一份有效备份，不改为远端保存', async () => {
	const { data, storage } = localBackups();
	const { api, editor } = setup();
	await editor.load();
	editor.form.body = '可恢复';
	editor.flushBackup();
	const valid = data.get(key);
	editor.form.title = '';
	editor.flushBackup();
	expect(editor.backupWarning).toContain('校验');
	editor.form.title = '有效';
	storage.setItem.mockImplementationOnce(() => {
		throw new Error('空间不足');
	});
	editor.flushBackup();
	expect(editor.backupWarning).toContain('无法写入');
	expect(data.get(key)).toBe(valid);
	expect(api.postUpdate).not.toHaveBeenCalled();
});

it('更新中继续输入，下一份备份基于新序号，不追加公开写入', async () => {
	const { data } = localBackups();
	const { api, editor } = setup();
	await editor.load();
	const gate = Promise.withResolvers<Post>();
	api.postUpdate = vi.fn(() => gate.promise);
	editor.form.body = '提交内容';
	const saving = editor.updatePublished();
	editor.form.body = '再改';
	editor.changed();
	gate.resolve({ ...published, version: 5, body: '提交内容' });
	expect(await saving).toBe(true);
	await vi.runAllTimersAsync();
	expect(api.postUpdate).toHaveBeenCalledTimes(1);
	expect(JSON.parse(data.get(key) ?? '')).toMatchObject({ version: 5, form: { body: '再改' } });
	expect(editor.status).toBe('unpublished');
	editor.form.body = '提交内容';
	editor.changed();
	expect(data.has(key)).toBe(false);
});

it('普通地址冲突不触发版本覆盖', async () => {
	const { api, editor } = setup(original);
	await editor.load();
	api.postUpdate = vi.fn().mockRejectedValue(new ApiError(409, 'conflict', '地址占用'));
	editor.form.slug = 'occupied';
	expect(await editor.save()).toBe(false);
	expect(editor.status).toBe('failed');
	expect(api.postGet).toHaveBeenCalledTimes(1);
	expect(editor.remote).toBeNull();
});

it.each(['publish', 'schedule', 'restore'] as const)(
	'%s 冲突后用最新序号重试原操作',
	async (name) => {
		localBackups();
		const { api, editor } = setup(original);
		await editor.load();
		const latest = { ...original, version: 5, title: '对方标题' };
		api.postGet = vi.fn(async () => latest);
		const execute = vi
			.fn()
			.mockRejectedValueOnce(new ApiError(409, 'conflict', '已改', {}, 5))
			.mockResolvedValue({ ...latest, version: 6 });
		api.postPublish = execute;
		api.postSchedule = execute;
		api.postRevisionRestore = execute;
		api.postRevisionList = vi.fn(async () => ({ items: [] }));
		editor.at = '2027-01-01T00:00:00Z';
		expect(await (name === 'restore' ? editor.restore('rev') : editor[name]())).toBe(false);
		expect(editor.status).toBe('conflict');
		expect(await editor.resolve(true)).toBe(true);
		const args = name === 'restore' ? ['post', 'rev'] : ['post'];
		const extra = name === 'schedule' ? { at: '2027-01-01T00:00:00.000Z' } : {};
		expect(execute).toHaveBeenNthCalledWith(1, ...args, { ...extra, expectedVersion: 1 });
		expect(execute).toHaveBeenNthCalledWith(2, ...args, { ...extra, expectedVersion: 5 });
		expect(editor.post?.version).toBe(6);
		expect(api.postUpdate).not.toHaveBeenCalled();
	},
);

it('冲突详情读取失败仍暂停写入，再次读取后覆盖也要复查新序号', async () => {
	const { api, editor } = setup(original);
	await editor.load();
	api.postGet = vi
		.fn<typeof api.postGet>()
		.mockRejectedValueOnce(new ApiError(0, 'network', '离线'))
		.mockResolvedValueOnce({ ...original, version: 3, body: '来自其他位置' })
		.mockResolvedValueOnce({ ...original, version: 4, body: '再次更新' });
	api.postUpdate = vi
		.fn<typeof api.postUpdate>()
		.mockRejectedValueOnce(new ApiError(409, 'conflict', '过期', {}, 2))
		.mockRejectedValueOnce(new ApiError(409, 'conflict', '过期', {}, 4));
	editor.form.body = '本地';
	await editor.save();
	expect(editor.status).toBe('conflict');
	expect(editor.loading.error?.code).toBe('network');
	editor.changed();
	await vi.runAllTimersAsync();
	expect(api.postUpdate).toHaveBeenCalledTimes(1);
	await editor.loadRemote();
	expect(await editor.resolve(true)).toBe(false);
	expect(api.postUpdate).toHaveBeenLastCalledWith('post', { expectedVersion: 3, body: '本地' });
	expect(editor.remote?.version).toBe(4);
	expect(editor.form.body).toBe('本地');
});

it('定时稿在其他位置发布，载入后继续编辑只写本地', async () => {
	const { data } = localBackups();
	const { api, editor } = setup({ ...original, status: 'scheduled' });
	await editor.load();
	api.postGet = vi.fn(async () => published);
	api.postUpdate = vi.fn().mockRejectedValue(new ApiError(409, 'conflict', '已发布', {}, 4));
	editor.form.body = '定时前';
	await editor.save();
	await editor.resolve(false);
	editor.form.body = '发布后';
	editor.changed();
	await vi.runAllTimersAsync();
	expect(api.postUpdate).toHaveBeenCalledTimes(1);
	expect(JSON.parse(data.get(key) ?? '')).toMatchObject({ version: 4, form: { body: '发布后' } });
});

it('其他标签页已换掉备份时，更新成功不误删对方的备份', async () => {
	const { data } = localBackups();
	const { editor } = setup();
	await editor.load();
	editor.form.body = '本页';
	editor.flushBackup();
	const other = JSON.stringify({ version: 4, form: { ...editor.form, body: '另一页' } });
	data.set(key, other);
	expect(await editor.updatePublished()).toBe(true);
	expect(editor.backupWarning).toContain('另一标签页');
	expect(data.get(key)).toBe(other);
});
