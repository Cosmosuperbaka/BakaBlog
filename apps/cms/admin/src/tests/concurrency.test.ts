import { buildPath, postSchema, routes } from '@bakablog/contract';
import { afterEach, expect, it, vi } from 'vitest';
import { draft, failure, fixture, success } from '../../../server/src/tests/fixture.ts';
import { createClient, type Transport } from '../lib/api.ts';
import { postEditor } from '../lib/post-editor.svelte.ts';
import { localBackups } from './storage.ts';

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

async function start(status: 'draft' | 'published' | 'scheduled' = 'published') {
	const f = await fixture({}, { logger: { error: vi.fn() } });
	await f.login();
	const backups = localBackups();
	const { id } = await success(postSchema, f.request('postCreate', { data: draft }), 201);
	const params = { id };
	const names = [
		'siteSettingsGet',
		'postGet',
		'postUpdate',
		'postPublish',
		'postSchedule',
		'postUnpublish',
	] as const;
	const fetch: Transport = async (url, init) => {
		const name = names.find(
			(key) => routes[key].method === init.method && buildPath(key, params) === url,
		);
		if (!name) throw new Error(url);
		const data: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
		return f.request(name, { params, data });
	};
	const api = createClient({ fetch });
	if (status === 'published') await api.postPublish(id, { expectedVersion: 1 });
	if (status === 'scheduled') {
		const at = new Date(+f.deps.now() + 1000).toISOString();
		await api.postSchedule(id, { expectedVersion: 1, at });
	}
	async function open() {
		const editor = postEditor(api, id, vi.fn());
		expect(await editor.load()).toBe(true);
		return editor;
	}
	return { f, api, id, params, open, ...backups };
}

it('甲：定时到点发布后，自动保存冲突合并只更新本机备份，专用按钮才允许公开', async () => {
	const { f, api, id, open, onlyBackup, data } = await start('scheduled');
	const editor = await open();
	const update = vi.spyOn(api, 'postUpdate');
	vi.useFakeTimers();
	editor.form.body = '半成品';
	editor.changed();
	await f.advance(1000);
	await vi.advanceTimersByTimeAsync(1000);
	expect(editor.status).toBe('conflict');
	expect(editor.remote).toMatchObject({ status: 'published', version: 3 });
	expect(onlyBackup()).toMatchObject({
		version: 2,
		base: { body: draft.body },
		form: { body: '半成品' },
	});
	expect(await editor.resolve(true)).toBe(true);
	await vi.advanceTimersByTimeAsync(5000);
	expect(editor.status).toBe('unpublished');
	expect(onlyBackup()).toMatchObject({
		version: 3,
		base: { body: draft.body },
		form: { body: '半成品' },
	});
	expect(update).toHaveBeenCalledExactlyOnceWith(id, { expectedVersion: 2, body: '半成品' });
	expect(await api.postGet(id)).toMatchObject({
		version: 3,
		status: 'published',
		body: draft.body,
	});
	expect(await editor.updatePublished()).toBe(true);
	expect(update).toHaveBeenLastCalledWith(id, { expectedVersion: 3, body: '半成品' });
	expect(await api.postGet(id)).toMatchObject({ version: 4, body: '半成品' });
	expect(data.size).toBe(0);
});

it('乙：旧备份只改正文，恢复与更新都保留远端的标题和留言开关', async () => {
	const { api, id, open, onlyKey, onlyBackup } = await start();
	const first = await open();
	first.form.body = '本地';
	first.dispose();
	await api.postUpdate(id, { expectedVersion: 2, title: '新标题', commentsEnabled: false });
	const update = vi.spyOn(api, 'postUpdate');
	const editor = await open();
	expect(editor.backups[0]?.fields).toEqual({
		local: ['body'],
		remote: ['commentsEnabled', 'title'],
		both: [],
		overwritten: [],
	});
	expect(editor.recoverBackup(onlyKey())).toBe(true);
	expect(editor.form).toMatchObject({ title: '新标题', commentsEnabled: false, body: '本地' });
	expect(onlyBackup()).toMatchObject({
		version: 3,
		base: { title: '新标题', commentsEnabled: false },
		form: { body: '本地' },
	});
	expect(update).not.toHaveBeenCalled();
	expect(await editor.updatePublished()).toBe(true);
	expect(update).toHaveBeenCalledExactlyOnceWith(id, { expectedVersion: 3, body: '本地' });
	expect(await api.postGet(id)).toMatchObject({
		title: '新标题',
		commentsEnabled: false,
		version: 4,
	});
});

it('丙：请求中撤销输入后只接收最新文章，无重试按钮也无法重发补丁', async () => {
	const { api, id, open, data } = await start();
	const editor = await open();
	await api.postUpdate(id, { expectedVersion: 2, title: '对方标题' });
	const update = vi.spyOn(api, 'postUpdate');
	editor.form.body = '临时试写';
	const saving = editor.updatePublished();
	editor.form.body = draft.body;
	expect(await saving).toBe(false);
	expect(editor.status).toBe('idle');
	expect(editor.canRetry).toBe(false);
	expect(editor.remote).toBeNull();
	expect(editor.saving.error).toBeNull();
	expect(editor.needsConfirmation).toBe(false);
	expect(editor.form.title).toBe('对方标题');
	expect(await editor.resolve(true)).toBe(false);
	expect(update).toHaveBeenCalledExactlyOnceWith(id, { expectedVersion: 2, body: '临时试写' });
	expect(await api.postGet(id)).toMatchObject({ title: '对方标题', version: 3 });
	expect(data.size).toBe(0);
});

it('壬：草稿只写正文，合并时不重新打开对方关闭的留言', async () => {
	const { api, id, open, data } = await start('draft');
	const editor = await open();
	await api.postUpdate(id, { expectedVersion: 1, commentsEnabled: false });
	const update = vi.spyOn(api, 'postUpdate');
	editor.form.body = '本地';
	expect(await editor.save()).toBe(false);
	expect(editor.conflictFields).toEqual({
		local: ['body'],
		remote: ['commentsEnabled'],
		both: [],
		overwritten: [],
	});
	expect(await editor.resolve(true)).toBe(true);
	expect(update).toHaveBeenNthCalledWith(1, id, { expectedVersion: 1, body: '本地' });
	expect(update).toHaveBeenNthCalledWith(2, id, { expectedVersion: 2, body: '本地' });
	expect(await api.postGet(id)).toMatchObject({ version: 3, commentsEnabled: false, body: '本地' });
	expect(data.size).toBe(0);
});

it('庚：条件写入缺正文、地址占用与序号优先级，写修订失败时文章和序号一起回滚', async () => {
	const { f, api, id, params } = await start();
	for (const name of [
		'postUpdate',
		'postPublish',
		'postSchedule',
		'postRevisionRestore',
	] as const) {
		const error = await failure(
			f.request(name, { params: { ...params, revisionId: 'revision' } }),
			400,
			'invalid_input',
		);
		expect(error.fields).toHaveProperty('$');
	}
	await success(postSchema, f.request('postCreate', { data: { ...draft, slug: 'taken' } }), 201);
	await expect(api.postUpdate(id, { expectedVersion: 2, slug: 'taken' })).rejects.toMatchObject({
		status: 409,
		version: undefined,
	});
	await expect(api.postUpdate(id, { expectedVersion: 1, slug: 'taken' })).rejects.toMatchObject({
		status: 409,
		version: 2,
	});
	const before = await api.postGet(id);
	f.db.exec(
		"CREATE TEMP TRIGGER fail_revision BEFORE INSERT ON revisions BEGIN SELECT RAISE(ABORT,'模拟故障'); END",
	);
	await failure(
		f.request('postUpdate', { params, data: { expectedVersion: 2, body: '应回滚' } }),
		500,
		'internal',
	);
	expect(await api.postGet(id)).toEqual(before);
});

it('癸：重复发布、重复撤回、相同定时和满三十天自动清理都推进序号', async () => {
	const { f, api, id, params } = await start();
	expect((await api.postPublish(id, { expectedVersion: 2 })).version).toBe(3);
	expect((await api.postUnpublish(id)).version).toBe(4);
	expect((await api.postUnpublish(id)).version).toBe(5);
	const at = new Date(+f.deps.now() + 60000).toISOString();
	expect((await api.postSchedule(id, { at, expectedVersion: 5 })).version).toBe(6);
	expect((await api.postSchedule(id, { at, expectedVersion: 6 })).version).toBe(7);
	expect((await f.request('postDelete', { params })).status).toBe(204);
	f.db.exec(
		"CREATE TEMP TABLE deleted(v INTEGER); CREATE TEMP TRIGGER trace BEFORE DELETE ON posts BEGIN INSERT INTO deleted VALUES(OLD.data->>'version'); END",
	);
	await f.advance(30 * 86400000);
	expect(f.db.prepare('SELECT v FROM deleted').all()).toEqual([{ v: 9 }]);
});
