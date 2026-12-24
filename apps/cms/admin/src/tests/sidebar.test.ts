import { render } from 'svelte/server';
import { beforeEach, expect, it, vi } from 'vitest';
import Sidebar from '../components/shell/Sidebar.svelte';

const admin = vi.hoisted(() => ({
	readerOrigin: null as string | null,
	summary: { stats: null as unknown },
	deploy: { action: { busy: false, error: null }, hooked: null as boolean | null, trigger() {} },
	auth: { busy: false },
}));
vi.mock('../lib/app.ts', () => ({ admin }));
vi.mock('../components/ui/theme.svelte.ts', () => ({ theme: { scheme: 'light' } }));

const sidebar = () =>
	render(Sidebar, { props: { current: null } }).body.replace(/<!--[\s\S]*?-->/g, '');
beforeEach(() => {
	admin.readerOrigin = null;
	admin.summary.stats = null;
	admin.deploy.hooked = null;
});

it('侧栏仅在会话提供前台地址时显示前台链接', () => {
	admin.readerOrigin = 'https://blog.example.com';
	const html = sidebar();
	expect(html).toContain(`href="${admin.readerOrigin}"`);
	admin.readerOrigin = null;
	expect(sidebar()).not.toContain('target="_blank"');
});

it('侧栏显示篇数、待审数与未同步的改动，没配钩子时不能重新构建', () => {
	expect(sidebar()).toContain('正在读取同步状态');
	admin.summary.stats = {
		posts: { draft: 2, scheduled: 1, published: 4, trashed: 9 },
		pendingFriendApplications: 3,
		pendingComments: 0,
		pendingChanges: 5,
	};
	admin.deploy.hooked = false;
	const html = sidebar();
	expect(html).toMatch(/文章<\/span>\s*(?:<span[^>]*>)+7</);
	expect(html).toContain('3 待审');
	expect(html).not.toContain('0 待审');
	expect(html.replace(/<[^>]*>/g, '')).toContain('有 5 处改动未同步到前台');
	expect(html).toMatch(/<button[^>]*class="rebuild[^>]*disabled/);
	expect(html).toContain('还没有部署钩子');
});

const quiet = {
	posts: { draft: 0, scheduled: 0, published: 0, trashed: 0 },
	pendingFriendApplications: 0,
	pendingComments: 0,
	pendingChanges: 0,
};

it('刚装好时不说前台已是最新，发布过东西就照常报改动', () => {
	admin.summary.stats = { ...quiet, lastDeploy: null };
	const html = sidebar();
	expect(html).toContain('前台还没有构建过');
	expect(html).not.toContain('前台已是最新');
	expect(html).toMatch(/class="dot[^"]*idle/);
	admin.summary.stats = { ...quiet, pendingChanges: 1, lastDeploy: null };
	expect(sidebar().replace(/<[^>]*>/g, '')).toContain('有 1 处改动未同步到前台');
});

it('上一次构建请求没成功时，侧栏一直写着，点它去部署页', () => {
	const stats = { ...quiet, lastDeploy: { ok: false } };
	admin.summary.stats = stats;
	const html = sidebar();
	expect(html).toMatch(/<a[^>]*href="\/settings\/deploy"[^>]*>上一次构建请求没有成功</);
	expect(html).not.toContain('前台已是最新');
	expect(html).not.toMatch(/class="dot[^"]*done/);
	admin.summary.stats = { ...stats, lastDeploy: { ok: true } };
	expect(sidebar()).toContain('前台已是最新');
});
