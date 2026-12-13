import { render } from 'svelte/server';
import { expect, it, vi } from 'vitest';
import Sidebar from '../components/shell/Sidebar.svelte';

const admin = vi.hoisted(() => ({
	readerOrigin: null as string | null,
	badge: { count: 0 },
	auth: { busy: false },
}));
vi.mock('../lib/app.ts', () => ({ admin }));
vi.mock('../components/ui/theme.svelte.ts', () => ({ theme: { scheme: 'light' } }));

it('侧栏仅在会话提供前台地址时显示前台链接', () => {
	const sidebar = () => render(Sidebar, { props: { current: null } }).body;
	admin.readerOrigin = 'https://blog.example.com';
	const html = sidebar();
	expect(html).toContain(`href="${admin.readerOrigin}"`);
	expect(html).toContain('前台');
	admin.readerOrigin = null;
	expect(sidebar()).not.toContain('前台');
});
