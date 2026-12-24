// @vitest-environment svelte-client

import { buildPath } from '@bakablog/contract';
import { flushSync, tick } from 'svelte';
import { expect, it, vi } from 'vitest';
import { createAdmin, editPath, match, paths, revisionPath } from '../lib/admin.svelte.ts';
import { ApiError, type Transport } from '../lib/api.ts';
import { leaveMessage } from '../lib/leave-guard.svelte.ts';
import { original, published, site } from './post.ts';
import { localBackups, memoryStorage } from './storage.ts';
import { watchEditor, watchGuard } from './watch.svelte.ts';

function environment(path: string, readerOrigin: string | null = null) {
	const location = new URL(path, 'https://example.com');
	const confirm = vi.fn(() => false);
	const stack: { href: string; state: { index: number } | null }[] = [
		{ href: location.href, state: null },
	];
	let position = 0;
	const history = {
		/** 新打开的网址没有记号，由页面自己写进去。 */
		get state() {
			return stack[position]?.state ?? null;
		},
		replaceState(state: { index: number }, _title: string, next: string) {
			location.href = new URL(next, location).href;
			stack[position] = { href: location.href, state };
		},
		pushState(state: { index: number }, title: string, next: string) {
			position++;
			stack.splice(position);
			this.replaceState(state, title, next);
		},
		go(delta: number) {
			position += delta;
			location.href = stack[position]?.href ?? '';
		},
	};
	let authenticated = false;
	const send: Transport = async (url, { body, method }) => {
		if (url === buildPath('login')) authenticated = true;
		if (url === buildPath('logout')) authenticated = false;
		if (url === buildPath('session'))
			return Response.json({ authenticated, readerOrigin: authenticated ? readerOrigin : null });
		if (url === buildPath('login') || url === buildPath('logout'))
			return Response.json({ authenticated });
		if (authenticated && [buildPath('stats'), buildPath('deploySettingsGet')].includes(url))
			return Response.json({});
		if (authenticated && url === buildPath('postCreate') && method === 'POST')
			return Response.json({ ...original, ...JSON.parse(String(body)) });
		if (url === buildPath('siteSettingsGet')) return Response.json(site);
		if (url === buildPath('postGet', { id: published.id })) return Response.json(published);
		return Response.json(
			{ error: { code: 'unauthenticated', message: '请登录' } },
			{ status: 401 },
		);
	};
	const browser = Object.assign(new EventTarget(), {
		location,
		history,
		confirm,
		scrollY: 0,
		sessionStorage: memoryStorage().storage,
	});
	const transport = vi.fn(send);
	const admin = createAdmin(browser as unknown as Window, transport);
	async function login() {
		admin.password = '测试';
		await admin.login();
	}
	return {
		admin,
		confirm,
		history,
		location,
		login,
		browser,
		transport,
		expire: () => (authenticated = false),
		restore: () => (authenticated = true),
	};
}

it('静态与动态路由双向匹配，拒绝额外路径和损坏的转义', () => {
	for (const [page, path] of Object.entries(paths)) expect(match(path)).toEqual({ page });
	expect(match(editPath(null))).toEqual({ page: 'edit' });
	expect(match(editPath('文/章'))).toEqual({ page: 'edit', id: '文/章' });
	expect(match(revisionPath('1', '版 2'))).toEqual({
		page: 'revisions',
		id: '1',
		revisionId: '版 2',
	});
	for (const path of [
		'/media',
		'/posts/%',
		'/posts/new/revisions',
		'/posts/1/wrong',
		'/settings/x',
	])
		expect(match(path).page).toBe('missing');
});

it('直接打开深层地址，登录后保留查询与锚点，退出回登录页', async () => {
	const path = '/posts/one/revisions/two?tab=1#part';
	const readerOrigin = 'https://blog.example.com';
	const { admin, location, login } = environment(path, readerOrigin);
	await admin.start();
	expect(admin.readerOrigin).toBeNull();
	expect(location.pathname).toBe(paths.login);
	expect(location.searchParams.get('next')).toBe(path);
	await login();
	expect(admin.authenticated).toBe(true);
	expect(admin.readerOrigin).toBe(readerOrigin);
	expect(admin.password).toBe('');
	expect(admin.route.revisionId).toBe('two');
	expect(location.pathname + location.search + location.hash).toBe(path);
	await admin.logout();
	expect(admin.authenticated).toBe(false);
	expect(admin.readerOrigin).toBeNull();
	expect(location.pathname).toBe(paths.login);
});

it('未保存时阻止跳转与关闭，可取消后退，确认后支持前进', async () => {
	const { admin, history, location, login, confirm } = environment(paths.posts);
	await admin.start();
	await login();
	admin.go(editPath(null));
	const editor = admin.openEditor();
	editor.model.form.title = '未保存';
	const event = { preventDefault: vi.fn() };
	admin.beforeUnload(event as unknown as BeforeUnloadEvent);
	expect(event.preventDefault).toHaveBeenCalledOnce();
	admin.go(paths.friends);
	expect(admin.route.page).toBe('edit');
	history.go(-1);
	admin.pop();
	expect(location.pathname).toBe(editPath(null));
	confirm.mockReturnValue(true);
	history.go(-1);
	admin.pop();
	editor.close();
	expect(admin.route.page).toBe('posts');
	history.go(1);
	admin.pop();
	expect(admin.route.page).toBe('edit');
});

it('筛选与页码记在地址里，返回时滚动位置照旧，回列表的链接也落在原处，刷新都不丢', async () => {
	const { admin, browser, history, location, login, transport } = environment(paths.posts);
	await admin.start();
	expect(history).toHaveProperty('scrollRestoration', 'manual');
	await login();
	const { version } = admin;
	admin.annotate(new URLSearchParams({ status: 'draft', page: '2' }));
	expect(location.search).toBe('?status=draft&page=2');
	expect(Object.fromEntries(admin.query())).toEqual({ status: 'draft', page: '2' });
	expect(admin.version).toBe(version);

	browser.scrollY = 640;
	admin.go(editPath('one'));
	expect(admin.top).toBe(0);
	expect(admin.list).toEqual({ path: '/?status=draft&page=2', top: 640 });
	browser.scrollY = 90;
	admin.go(paths.comments);
	browser.scrollY = 5;
	history.go(-2);
	admin.pop();
	expect(location.search).toBe('?status=draft&page=2');
	expect(admin.top).toBe(640);
	browser.scrollY = 640;
	history.go(2);
	admin.pop();
	expect(admin.top).toBe(5);
	history.go(-1);
	admin.pop();
	expect(admin.top).toBe(90);

	browser.scrollY = 77;
	admin.beforeUnload({ preventDefault: vi.fn() } as unknown as BeforeUnloadEvent);
	const reloaded = createAdmin(browser as unknown as Window, transport);
	await reloaded.start();
	expect(reloaded.top).toBe(77);
	expect(reloaded.list).toEqual({ path: '/?status=draft&page=2', top: 640 });
	history.go(-1);
	reloaded.pop();
	expect(reloaded.top).toBe(640);
});

it('存着的位置认不得时从头来过', () => {
	const { browser } = environment(paths.posts);
	browser.sessionStorage.setItem('bakablog:admin:trail', '{"tops":[]}');
	const admin = createAdmin(browser as unknown as Window);
	expect(admin.top).toBe(0);
	expect(admin.list).toEqual({ path: paths.posts, top: 0 });
});

it('从地址栏新打开的一页从头看起，不落到这个标签页最早那一页停下的地方', async () => {
	const { browser, transport } = environment(paths.comments);
	const list = { path: '/?status=draft', top: 640 };
	browser.sessionStorage.setItem(
		'bakablog:admin:trail',
		JSON.stringify({ tops: { 0: 640 }, list }),
	);
	const admin = createAdmin(browser as unknown as Window, transport);
	await admin.start();
	expect(admin.top).toBe(0);
	expect(admin.list).toEqual(list);
});

it('用着用着登录过期：页面与没存的内容留在原处，重新登录后接着用并马上补存', async () => {
	const readerOrigin = 'https://blog.example.com';
	const { admin, location, login, expire, transport } = environment(editPath(null), readerOrigin);
	await admin.start();
	await login();
	const editor = admin.openEditor();
	await editor.load();
	editor.model.form.title = '写到一半';
	const { version } = admin;
	expire();
	await Promise.allSettled([admin.api.stats(), admin.api.postList()]);
	expect(admin.expired).toBe(true);
	expect(admin.authenticated).toBe(true);
	expect(admin.readerOrigin).toBe(readerOrigin);
	expect(location.pathname).toBe(editPath(null));
	transport.mockClear();
	await login();
	expect(admin.expired).toBe(false);
	expect(admin.version).toBe(version);
	await vi.waitFor(() => expect(editor.model.post?.title).toBe('写到一半'));
	expect(editor.model.dirty).toBe(false);
	expect(location.pathname).toBe(editPath(original.id));
	expect(admin.version).toBe(version);
	editor.close();
});

it('先关上登录框接着写：自动保存被拒不再弹出来，自己按保存才再问', async () => {
	const { admin, login, expire } = environment(editPath(null));
	await admin.start();
	await login();
	const editor = admin.openEditor();
	await editor.load();
	editor.model.form.title = '写到一半';
	expire();
	editor.model.autosave();
	await vi.waitFor(() => expect(admin.expired).toBe(true));
	admin.postpone();
	editor.model.form.body = '接着写';
	editor.model.autosave();
	await vi.waitFor(() => expect(editor.model.status).toBe('failed'));
	expect(admin.expired).toBe(false);
	expect(await editor.model.save()).toBe(false);
	expect(admin.expired).toBe(true);
	editor.close();
});

it('登录过期时连默认分类都没读到，重新登录后先补读再补存', async () => {
	const { admin, login, expire } = environment(editPath(null));
	await admin.start();
	await login();
	expire();
	const settings = admin.api.siteSettingsGet;
	admin.api.siteSettingsGet = vi
		.fn(settings)
		.mockRejectedValueOnce(new ApiError(401, 'unauthenticated', '请登录'));
	const editor = admin.openEditor();
	await editor.load();
	expect(editor.model.categories).toEqual([]);
	editor.model.form.title = '写到一半';
	await admin.summary.load();
	expect(admin.expired).toBe(true);
	await login();
	await vi.waitFor(() => expect(editor.model.post?.category).toBe(site.categories[0]));
	expect(editor.model.dirty).toBe(false);
	editor.close();
});

it('登录过期时手上没有要保的内容，登录后把这一页重读一遍；表单没存就不动它', async ({
	onTestFinished,
}) => {
	const { admin, browser, login, expire } = environment(paths.site);
	await admin.start();
	await login();
	const { version } = admin;
	expire();
	await admin.summary.load();
	expect(admin.expired).toBe(true);
	browser.scrollY = 300;
	await login();
	expect(admin.version).toBe(version + 1);
	expect(admin.top).toBe(300);
	onTestFinished(watchGuard(() => true));
	await tick();
	expire();
	await admin.summary.load();
	await login();
	expect(admin.expired).toBe(false);
	expect(admin.version).toBe(version + 1);
});

it('登录框可以先关上，下一次被拒时再问；别处登录好了，回到这一页就不用再输', async () => {
	const { admin, expire, login, restore } = environment(paths.posts);
	await admin.start();
	await login();
	expire();
	await admin.summary.load();
	admin.password = '打错了';
	admin.postpone();
	expect(admin.expired).toBe(false);
	expect(admin.password).toBe('');
	await admin.summary.load();
	expect(admin.expired).toBe(true);
	restore();
	admin.wake();
	await vi.waitFor(() => expect(admin.expired).toBe(false));
});

it('登录回跳仅接受本站路径', async () => {
	const { admin, location, login } = environment('/login?next=//other.example.com/posts');
	await admin.start();
	await login();
	expect(admin.authenticated).toBe(true);
	expect(admin.readerOrigin).toBeNull();
	expect(location.href).toBe('https://example.com/');
});

it('己：已发布文章输入不足一秒就离页，补写当前正文、基线与序号，阻止离页且零远端请求', async ({
	onTestFinished,
}) => {
	vi.useFakeTimers();
	const { data, onlyBackup } = localBackups();
	const { admin, transport, confirm } = environment(editPath(published.id));
	const { model, load, close } = admin.openEditor();
	const stop = watchEditor(model);
	onTestFinished(() => {
		stop();
		close();
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});
	await load();
	transport.mockClear();
	model.form.body = '立即离开';
	flushSync();
	await vi.advanceTimersByTimeAsync(300);
	expect(data.size).toBe(0);
	const event = { preventDefault: vi.fn(), returnValue: false };
	admin.beforeUnload(event as unknown as BeforeUnloadEvent);
	expect(event.preventDefault).toHaveBeenCalledOnce();
	expect(event.returnValue).toBe(true);
	expect(onlyBackup()).toMatchObject({
		version: published.version,
		base: { body: published.body },
		form: { body: '立即离开' },
	});
	admin.go(paths.posts);
	expect(confirm).toHaveBeenCalledOnce();
	expect(admin.route.page).toBe('edit');
	expect(transport).not.toHaveBeenCalled();
});

it('戊：其他页更改或丢弃备份及时通知，打开中的候选会刷新，关闭编辑器后停止监听', async ({
	onTestFinished,
}) => {
	const { data, onlyKey, onlyBackup, storage } = localBackups();
	onTestFinished(() => {
		vi.unstubAllGlobals();
	});
	function tab() {
		const { admin, browser } = environment(editPath(published.id));
		const editor = admin.openEditor();
		function notify(key: string | null, newValue: string | null) {
			browser.dispatchEvent(
				Object.assign(new Event('storage'), { key, newValue, storageArea: storage }),
			);
		}
		return { ...editor, notify };
	}
	const a = tab();
	await a.load();
	a.model.form.body = '甲';
	a.model.flushBackup();
	const key = onlyKey();
	const b = tab();
	await b.load();
	expect(b.model.backups[0]?.fields.local).toEqual(['body']);
	b.notify('bakablog:backup:other:1', null);
	expect(b.model.backupWarning).toBeNull();
	a.model.form.title = '再编辑';
	a.model.flushBackup();
	b.notify(key, data.get(key) ?? '');
	expect(b.model.backupWarning).toContain('更改');
	expect(b.model.backups[0]?.fields.local).toEqual(['title', 'body']);
	expect(onlyBackup().form.title).toBe('再编辑');
	expect(b.model.discardBackup(key)).toBe(true);
	a.notify(key, null);
	expect(a.model.backupWarning).toContain('删除');
	expect(a.model.form.body).toBe('甲');
	expect(data.size).toBe(0);
	a.model.form.body = '删除后继续';
	a.model.flushBackup();
	expect(onlyBackup().form.body).toBe('删除后继续');
	b.close();
	b.notify(null, null);
	expect(b.model.backupWarning).toContain('更改');
	a.close();
});

it('页面登记了未保存的改动时，关闭、跳转与注销都先确认，销毁后不再拦截', async () => {
	const { admin, confirm, login } = environment(paths.site);
	await admin.start();
	await login();
	let unsaved = true;
	const stop = watchGuard(() => unsaved);
	await tick();
	const event = { preventDefault: vi.fn(), returnValue: false };
	admin.beforeUnload(event as unknown as BeforeUnloadEvent);
	expect(event.preventDefault).toHaveBeenCalledOnce();
	admin.go(paths.friends);
	expect(confirm).toHaveBeenCalledWith(leaveMessage);
	expect(admin.route.page).toBe('site');
	unsaved = false;
	admin.go(paths.friends);
	expect(admin.route.page).toBe('friends');
	unsaved = true;
	stop();
	admin.go(paths.comments);
	expect(admin.route.page).toBe('comments');
});

it('同一篇文章的历史版本之间来回看不重新挂载，换一篇或回到编辑页才重来', async () => {
	const { admin, history, login } = environment(revisionPath('one'));
	await admin.start();
	await login();
	const { version } = admin;
	admin.go(revisionPath('one', 'a'));
	admin.go(revisionPath('one', 'b'));
	expect(admin.route).toEqual({ page: 'revisions', id: 'one', revisionId: 'b' });
	history.go(-1);
	admin.pop();
	expect(admin.route.revisionId).toBe('a');
	expect(admin.version).toBe(version);
	admin.go(revisionPath('two', 'a'));
	expect(admin.version).toBe(version + 1);
	admin.go(editPath('two'));
	expect(admin.version).toBe(version + 2);
	admin.go(revisionPath('two'));
	expect(admin.version).toBe(version + 3);
});

it('回到不带编号的历史版本页时，不再显示刚才看的那一版', async () => {
	const { admin } = environment(editPath(published.id));
	const revision = {
		id: 'a',
		postId: published.id,
		title: '标题',
		body: '旧文',
		author: '管理界面',
		createdAt: published.createdAt,
	};
	admin.api.postRevisionGet = vi.fn(async () => revision);
	const { model, load, close } = admin.openEditor();
	await load();
	await model.view('a');
	expect(model.revision).toEqual(revision);
	await model.view();
	expect(model.revision).toBeNull();
	expect(admin.api.postRevisionGet).toHaveBeenCalledOnce();
	// 还没读回来就又退了回去：迟到的那一版不能再冒出来。
	const late = Promise.withResolvers<typeof revision>();
	admin.api.postRevisionGet = vi.fn(() => late.promise);
	const reading = model.view('a');
	await model.view();
	late.resolve(revision);
	await reading;
	expect(model.revision).toBeNull();
	close();
});
