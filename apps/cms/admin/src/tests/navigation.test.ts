import { buildPath } from '@bakablog/contract';
import { expect, it, vi } from 'vitest';
import { createAdmin, editPath, match, paths, revisionPath } from '../lib/admin.svelte.ts';
import type { Transport } from '../lib/api.ts';

function environment(path: string) {
	const location = new URL(path, 'https://example.com');
	const confirm = vi.fn(() => false);
	const stack = [location.href];
	let position = 0;
	const history = {
		get state() {
			return { index: position };
		},
		replaceState(_: unknown, _title: string, next: string) {
			location.href = new URL(next, location).href;
			stack[position] = location.href;
		},
		pushState(_: unknown, _title: string, next: string) {
			position++;
			stack.splice(position);
			this.replaceState(_, _title, next);
		},
		go(delta: number) {
			position += delta;
			location.href = stack[position] ?? '';
		},
	};
	let authenticated = false;
	const send: Transport = async (url) => {
		if (url === buildPath('login')) authenticated = true;
		if (url === buildPath('logout')) authenticated = false;
		if ([buildPath('session'), buildPath('login'), buildPath('logout')].includes(url))
			return Response.json({ authenticated });
		if (url === buildPath('commentPendingCount') && authenticated)
			return Response.json({ count: 2 });
		return Response.json(
			{ error: { code: 'unauthenticated', message: '请登录' } },
			{ status: 401 },
		);
	};
	const admin = createAdmin({ location, history, confirm } as unknown as Window, send);
	async function login() {
		admin.password = '测试';
		await admin.login();
	}
	return { admin, confirm, history, location, login };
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
	const { admin, location, login } = environment(path);
	await admin.start();
	expect(location.pathname).toBe(paths.login);
	expect(location.searchParams.get('next')).toBe(path);
	await login();
	expect(admin.authenticated).toBe(true);
	expect(admin.password).toBe('');
	expect(admin.route.revisionId).toBe('two');
	expect(location.pathname + location.search + location.hash).toBe(path);
	await admin.logout();
	expect(admin.authenticated).toBe(false);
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
	admin.go(paths.notes);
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

it('任一受保护请求失效后只跳一次，重新登录恢复本页未保存的表单', async () => {
	const { admin, location, login } = environment(editPath(null));
	await admin.start();
	await login();
	const first = admin.openEditor();
	first.model.form.body = '保留我';
	await Promise.allSettled([admin.api.stats(), admin.api.postList()]);
	expect(location.searchParams.get('next')).toBe(editPath(null));
	expect(admin.authenticated).toBe(false);
	first.close();
	await login();
	const second = admin.openEditor();
	await second.load();
	expect(second.model.form.body).toBe('保留我');
	second.close();
});

it('登录回跳仅接受本站路径', async () => {
	const { admin, location, login } = environment('/login?next=//other.example.com/posts');
	await admin.start();
	await login();
	expect(location.href).toBe('https://example.com/');
});
