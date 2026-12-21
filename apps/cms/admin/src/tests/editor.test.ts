// @vitest-environment svelte-client
import type { Post } from '@bakablog/contract';
import { flushSync } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError, createClient } from '../lib/api.ts';
import { postEditor } from '../lib/post-editor.svelte.ts';
import { original, published, site, time } from './post.ts';
import { localBackups } from './storage.ts';
import { watchEditor } from './watch.svelte.ts';

/** 打开编辑页还会取一次分类。 */
function client() {
	const api = createClient();
	api.siteSettingsGet = vi.fn(async () => site);
	return api;
}

beforeEach(() => {
	localBackups();
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

it('停顿后只新建一次；新建中继续输入不丢字，下一轮只补差异', async () => {
	vi.useFakeTimers();
	const created = vi.fn();
	const gate = Promise.withResolvers<Post>();
	const api = client();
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
	const api = client();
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
	const api = client();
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
	const api = client();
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

const legacy = 'bakablog:published:post';
function setup(current = published) {
	vi.useFakeTimers();
	const api = client();
	api.postGet = vi.fn(async () => current);
	api.postUpdate = vi.fn(async (id, input) => {
		const { expectedVersion, ...patch } = input;
		return { ...current, ...patch, id, version: expectedVersion + 1 };
	});
	const editor = postEditor(api, current.id, vi.fn());
	return { api, editor };
}

it('定时中的文章照常自动保存，不生成本地备份', async () => {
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

it('已发布只在停顿一秒后按实例备份，保存、检查和状态动作不能暗中提交', async () => {
	const { data, storage, onlyBackup, onlyKey } = localBackups();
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
	expect(onlyKey()).toMatch(/^bakablog:published:post:.+/);
	expect(onlyBackup()).toEqual({
		version: 4,
		savedAt: new Date().toISOString(),
		base: { ...editor.form, body: published.body, tags: [] },
		form: editor.form,
	});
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
	const { data, onlyKey, onlyBackup } = localBackups();
	const first = setup().editor;
	await first.load();
	first.form.body = '手稿';
	first.changed();
	first.dispose();
	const key = onlyKey();
	const { api, editor } = setup(
		version === 4 ? published : { ...published, version, body: '线上' },
	);
	await editor.load();
	expect(editor.status).toBe('recoverable');
	expect(editor.backups).toEqual([
		{
			key,
			version: 4,
			savedAt: onlyBackup().savedAt,
			fields: {
				local: ['body'],
				remote: version === 4 ? [] : ['body'],
				both: version === 4 ? [] : ['body'],
				overwritten: version === 4 ? [] : ['body'],
			},
		},
	]);
	expect(editor.form.body).toBe(version === 4 ? published.body : '线上');
	editor.changed();
	expect(data.has(key)).toBe(true);
	expect(editor.recoverBackup(key)).toBe(true);
	expect(editor.status).toBe('unpublished');
	expect(editor.form.body).toBe('手稿');
	editor.changed();
	await vi.runAllTimersAsync();
	expect(onlyKey()).not.toBe(key);
	expect(onlyBackup().version).toBe(version);
	expect(api.postUpdate).not.toHaveBeenCalled();
	await editor.updatePublished();
	expect(api.postUpdate).toHaveBeenCalledExactlyOnceWith('post', {
		expectedVersion: version,
		body: '手稿',
	});
	expect(data.size).toBe(0);
});

it.each([4, 5])('服务端序号 %i，丢弃备份只清理本篇', async (version) => {
	const { data, onlyKey } = localBackups();
	const first = setup().editor;
	await first.load();
	first.form.title = '离页';
	first.flushBackup();
	const key = onlyKey();
	data.set('bakablog:published:other:test', '其他文章');
	const { api, editor } = setup({ ...published, version });
	await editor.load();
	expect(editor.discardBackup(key)).toBe(true);
	expect(editor.status).toBe('idle');
	expect(editor.form.title).toBe(published.title);
	expect([...data.values()]).toEqual(['其他文章']);
	expect(api.postUpdate).not.toHaveBeenCalled();
});

it.each(['{', '{"version":4,"form":{"title":"缺少字段"}}', '{"version":-1,"form":{}}'])(
	'损坏的备份 %s 被丢弃并提示',
	async (raw) => {
		const { data } = localBackups();
		const key = `${legacy}:broken`;
		data.set(key, raw);
		const { editor } = setup();
		await editor.load();
		expect(editor.backupWarning).toContain('已丢弃');
		expect(data.has(key)).toBe(false);
		expect(editor.form.body).toBe(published.body);
	},
);

it('无效表单和存储失败均提示，保留上一份有效备份，不改为远端保存', async () => {
	const { data, storage, onlyKey } = localBackups();
	const { api, editor } = setup();
	await editor.load();
	editor.form.body = '可恢复';
	editor.flushBackup();
	const key = onlyKey();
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
	const { data, onlyBackup } = localBackups();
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
	expect(onlyBackup()).toMatchObject({
		version: 5,
		base: { body: '提交内容' },
		form: { body: '再改' },
	});
	expect(editor.status).toBe('unpublished');
	editor.form.body = '提交内容';
	editor.changed();
	expect(data.size).toBe(0);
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
		expect(editor.canRetry).toBe(true);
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
	const { onlyBackup } = localBackups();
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
	expect(onlyBackup()).toMatchObject({ version: 4, form: { body: '发布后' } });
});

it('其他标签页已换掉备份时，更新成功不误删对方的备份', async () => {
	const { data, onlyKey, onlyBackup } = localBackups();
	const { editor } = setup();
	await editor.load();
	editor.form.body = '本页';
	editor.flushBackup();
	const key = onlyKey();
	const other = JSON.stringify({ ...onlyBackup(), form: { ...editor.form, body: '另一页' } });
	data.set(key, other);
	expect(await editor.updatePublished()).toBe(true);
	expect(editor.backupWarning).toContain('另一标签页');
	expect(data.get(key)).toBe(other);
});

it.for(['draft', 'scheduled', 'published'] as const)(
	'客户端监听 %s 正文和标签，在途继续输入按新序号保存',
	async (status, { onTestFinished }) => {
		const { data, onlyBackup } = localBackups();
		const current = { ...original, status };
		const { api, editor } = setup(current);
		const gate = Promise.withResolvers<Post>();
		vi.mocked(api.postUpdate).mockReturnValueOnce(gate.promise);
		onTestFinished(watchEditor(editor));
		await editor.load();
		flushSync();
		editor.form.body = '当次';
		flushSync();
		await vi.advanceTimersByTimeAsync(999);
		expect(data.size).toBe(0);
		expect(api.postUpdate).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		if (status === 'published') {
			expect(api.postUpdate).not.toHaveBeenCalled();
			expect(onlyBackup().form.body).toBe('当次');
			void editor.updatePublished();
		}
		expect(api.postUpdate).toHaveBeenCalledExactlyOnceWith('post', {
			expectedVersion: 1,
			body: '当次',
		});
		editor.form.tags.push('新标签');
		flushSync();
		await vi.advanceTimersByTimeAsync(1000);
		if (status === 'published') expect(onlyBackup().form.tags).toEqual(['新标签']);
		gate.resolve({ ...current, version: 2, body: '当次' });
		await vi.advanceTimersByTimeAsync(1100);
		expect(editor.form.tags).toEqual(['新标签']);
		if (status === 'published') {
			expect(api.postUpdate).toHaveBeenCalledTimes(1);
			expect(onlyBackup()).toMatchObject({
				version: 2,
				base: { body: '当次' },
				form: { tags: ['新标签'] },
			});
			expect(editor.status).toBe('unpublished');
		} else {
			expect(api.postUpdate).toHaveBeenCalledTimes(2);
			expect(api.postUpdate).toHaveBeenLastCalledWith('post', {
				expectedVersion: 2,
				tags: ['新标签'],
			});
			expect(editor.status).toBe('idle');
			expect(data.size).toBe(0);
		}
	},
);

it('辛：冲突立即按旧序号补写在途输入，读取失败也保留原先的备份计时器', async ({
	onTestFinished,
}) => {
	const { storage, onlyBackup } = localBackups();
	const { api, editor } = setup();
	onTestFinished(watchEditor(editor));
	await editor.load();
	const gate = Promise.withResolvers<Post>();
	api.postUpdate = vi.fn(() => gate.promise);
	api.postGet = vi
		.fn<typeof api.postGet>()
		.mockRejectedValueOnce(new ApiError(0, 'network', '离线'))
		.mockResolvedValue({ ...published, version: 5, title: '其他人' });
	editor.form.body = '先发';
	flushSync();
	const saving = editor.updatePublished();
	editor.form.body = '在途补写';
	flushSync();
	expect(onlyBackup().form.body).toBe('先发');
	gate.reject(new ApiError(409, 'conflict', '冲突', {}, 5));
	expect(await saving).toBe(false);
	expect(editor.status).toBe('conflict');
	expect(onlyBackup()).toMatchObject({
		version: 4,
		base: { title: '标题', body: '原文' },
		form: { body: '在途补写' },
	});
	await editor.loadRemote();
	expect(editor.remote?.version).toBe(5);
	storage.setItem.mockClear();
	await vi.advanceTimersByTimeAsync(1000);
	expect(storage.setItem).toHaveBeenCalledOnce();
	expect(onlyBackup()).toMatchObject({ version: 4, form: { body: '在途补写' } });
	expect(api.postUpdate).toHaveBeenCalledOnce();
	expect(editor.canRetry).toBe(false);
	expect(await editor.resolve(false)).toBe(true);
	expect(editor.form).toMatchObject({ title: '其他人', body: '原文' });
	expect(storage.length).toBe(0);
});

it('丁：两个实例的写入交错仍保留两份，选中恢复和后续更新只清理相应副本', async () => {
	const { storage, data } = localBackups();
	const a = setup().editor;
	const b = setup().editor;
	await a.load();
	await b.load();
	a.form.body = '甲';
	b.form.title = '乙';
	const get = storage.getItem;
	storage.getItem = (key) => {
		const value = get(key);
		storage.getItem = get;
		b.flushBackup();
		return value;
	};
	a.flushBackup();
	expect(data.size).toBe(2);
	const { editor, api } = setup();
	await editor.load();
	expect(editor.backups).toHaveLength(2);
	const first = editor.backups.find((item) => item.fields.local.includes('body'));
	const second = editor.backups.find((item) => item.fields.local.includes('title'));
	if (!first || !second) throw new Error('两份修改都应当可以选择');
	const other = data.get(second.key);
	expect(editor.recoverBackup(first.key)).toBe(true);
	expect(editor.form).toMatchObject({ body: '甲', title: published.title });
	expect(data.has(first.key)).toBe(false);
	expect(data.size).toBe(2);
	expect(api.postUpdate).not.toHaveBeenCalled();
	expect(await editor.updatePublished()).toBe(true);
	expect([...data.entries()]).toEqual([[second.key, other]]);
});

it('多份备份可逐份丢弃，也可保留并另起一份，旧格式直接删除', async () => {
	const { data, onlyKey } = localBackups();
	const a = setup().editor;
	const b = setup().editor;
	await a.load();
	await b.load();
	a.form.body = '甲';
	a.flushBackup();
	const first = onlyKey();
	await vi.advanceTimersByTimeAsync(10);
	b.form.body = '乙';
	b.flushBackup();
	data.set(legacy, data.get(first) ?? '');
	const { editor } = setup();
	await editor.load();
	expect(data.has(legacy)).toBe(false);
	expect(editor.backups.map((item) => item.savedAt)).toEqual([
		new Date().toISOString(),
		new Date(Date.now() - 10).toISOString(),
	]);
	expect(editor.discardBackup(first)).toBe(true);
	expect(data.has(first)).toBe(false);
	expect(editor.backups.map((item) => item.key)).toEqual([onlyKey()]);
	const kept = onlyKey();
	editor.skipBackups();
	expect(editor.status).toBe('idle');
	editor.form.title = '第三份';
	editor.flushBackup();
	expect(data.size).toBe(2);
	expect(data.has(kept)).toBe(true);
});

it.each(['discardBackup', 'recoverBackup'] as const)(
	'候选已被其他标签页改写，%s 不操作新内容',
	async (action) => {
		const { data, onlyKey, onlyBackup } = localBackups();
		const first = setup().editor;
		await first.load();
		first.form.body = '旧副本';
		first.flushBackup();
		const { editor } = setup();
		await editor.load();
		const key = onlyKey();
		const other = JSON.stringify({ ...onlyBackup(), form: { ...first.form, body: '新副本' } });
		data.set(key, other);
		expect(editor[action](key)).toBe(false);
		expect(editor.backupWarning).toContain('另一标签页');
		expect(editor.form.body).toBe('原文');
		expect(data.get(key)).toBe(other);
	},
);

it('校验基线、序号与保存时间，只丢弃损坏的副本，恢复时写入失败保留原件', async () => {
	const { data, onlyKey, onlyBackup, storage } = localBackups();
	const first = setup().editor;
	await first.load();
	first.form.body = '保留';
	first.flushBackup();
	const valid = onlyBackup();
	const originalKey = onlyKey();
	for (const [index, patch] of [
		{ base: undefined },
		{ base: { body: '缺少其他字段' } },
		{ base: { ...valid.base, title: '' } },
		{ version: 0 },
		{ savedAt: '无效' },
	].entries()) {
		data.set(`${legacy}:bad${index}`, JSON.stringify({ ...valid, ...patch }));
	}
	const { editor, api } = setup();
	await editor.load();
	expect(editor.backupWarning).toContain('已丢弃');
	expect(onlyKey()).toBe(originalKey);
	storage.setItem.mockImplementationOnce(() => {
		throw new Error('空间不足');
	});
	expect(editor.recoverBackup(originalKey)).toBe(true);
	expect(editor.form.body).toBe('保留');
	expect(editor.backupWarning).toContain('无法写入');
	expect(onlyKey()).toBe(originalKey);
	expect(api.postUpdate).not.toHaveBeenCalled();
});

it('明确更新已发布文章后允许重试，重叠字段只提示实际回退，未改字段保留远端值', async () => {
	localBackups();
	const { api, editor } = setup();
	await editor.load();
	const latest = {
		...published,
		version: 5,
		title: '新标题',
		body: '远端',
		tags: ['同改'],
		commentsEnabled: false,
	};
	api.postGet = vi.fn(async () => latest);
	api.postUpdate = vi
		.fn<typeof api.postUpdate>()
		.mockRejectedValueOnce(new ApiError(409, 'conflict', '冲突', {}, 5))
		.mockResolvedValueOnce({
			...latest,
			version: 6,
			body: '本地',
			canonicalUrl: 'https://example.com/a',
		});
	Object.assign(editor.form, {
		body: '本地',
		tags: ['同改'],
		canonicalUrl: 'https://example.com/a',
	});
	expect(await editor.updatePublished()).toBe(false);
	expect(editor.conflictFields).toEqual({
		local: ['tags', 'body', 'canonicalUrl'],
		remote: ['commentsEnabled', 'title', 'tags', 'body'],
		both: ['tags', 'body'],
		overwritten: ['body'],
	});
	expect(await editor.resolve(true)).toBe(true);
	expect(api.postUpdate).toHaveBeenLastCalledWith('post', {
		expectedVersion: 5,
		body: '本地',
		canonicalUrl: 'https://example.com/a',
	});
	expect(editor.status).toBe('idle');
});

it('自动保存期间撤销标题并加标签，合并已发布版本只备份当前差异，继续输入也不重发', async ({
	onTestFinished,
}) => {
	const { onlyBackup } = localBackups();
	const { api, editor } = setup(original);
	const gate = Promise.withResolvers<Post>();
	api.postUpdate = vi.fn(() => gate.promise);
	onTestFinished(watchEditor(editor));
	await editor.load();
	editor.form.title = '后来撤销';
	editor.form.body = '半成品';
	flushSync();
	await vi.advanceTimersByTimeAsync(1000);
	expect(api.postUpdate).toHaveBeenCalledExactlyOnceWith('post', {
		expectedVersion: 1,
		title: '后来撤销',
		body: '半成品',
	});
	editor.form.title = original.title;
	editor.form.tags.push('新标签');
	flushSync();
	api.postGet = vi.fn(async () => ({
		...published,
		title: '对方标题',
		body: '已发表',
		commentsEnabled: false,
	}));
	gate.reject(new ApiError(409, 'conflict', '冲突', {}, 4));
	await vi.advanceTimersByTimeAsync(0);
	expect(editor.conflictFields).toEqual({
		local: ['tags', 'body'],
		remote: ['commentsEnabled', 'title', 'body'],
		both: ['body'],
		overwritten: ['body'],
	});
	expect(onlyBackup()).toMatchObject({
		version: 1,
		base: { title: original.title },
		form: { tags: ['新标签'] },
	});
	expect(await editor.resolve(true)).toBe(true);
	expect(editor.status).toBe('unpublished');
	expect(onlyBackup()).toMatchObject({
		version: 4,
		base: { title: '对方标题', body: '已发表', tags: [], commentsEnabled: false },
		form: { title: '对方标题', body: '半成品', tags: ['新标签'], commentsEnabled: false },
	});
	editor.form.body = '继续写';
	flushSync();
	await vi.advanceTimersByTimeAsync(1000);
	expect(onlyBackup().form.body).toBe('继续写');
	expect(api.postUpdate).toHaveBeenCalledOnce();
});

it('新文章归到第一个分类，不算改动；分类选项来自站点设置', async () => {
	const api = client();
	const editor = postEditor(api, null, vi.fn());
	await editor.load();
	expect(editor.categories).toEqual(['生活', '技术']);
	expect(editor.form.category).toBe('生活');
	expect(editor.dirty).toBe(false);
	expect(editor.needsConfirmation).toBe(false);
});
