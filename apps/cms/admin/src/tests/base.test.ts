// @vitest-environment happy-dom
import { MCP_PATH } from '@bakablog/contract';
import { expect, it, vi } from 'vitest';

vi.hoisted(() => {
	// 服务端发入口页时写上的：后台放在域名下的这段路径里。
	document.documentElement.dataset.base = '/cms';
});

import { linkTarget } from '../editor/link.ts';
import { applyPatch } from '../editor/preview/patch.ts';
import { createAdmin, editPath, match, paths, revisionPath } from '../lib/admin.svelte.ts';
import { at, imageUrl } from '../lib/base.ts';

it('页面、接口与媒体库的图都带上后台所在的路径，别处的图照原样', () => {
	expect(paths).toMatchObject({
		posts: '/cms/',
		login: '/cms/login',
		tokens: '/cms/settings/tokens',
	});
	expect(revisionPath('a b', 'r')).toBe('/cms/posts/a%20b/revisions/r');
	expect(at(MCP_PATH)).toBe('/cms/mcp');
	expect(imageUrl('/media/a/b.png')).toBe('/cms/media/a/b.png');
	expect(imageUrl('https://example.com/media/b.png')).toBe('https://example.com/media/b.png');
	expect(linkTarget('/media/a/b.png', null)).toBe('/cms/media/a/b.png');
	expect(linkTarget('/posts/sea/', 'https://example.com')).toBe('https://example.com/posts/sea/');
});

it('渲染出来的正文里，媒体库的图换成后台里的地址，没变的图不重新加载', () => {
	const box = document.createElement('div');
	const html = '<table><tbody><tr><td><img src="/media/m/a.png"></td></tr></tbody></table>';
	applyPatch(box, html);
	const image = box.querySelector('img');
	expect(image?.getAttribute('src')).toBe('/cms/media/m/a.png');
	expect(applyPatch(box, html)).toEqual({ kept: 1, replaced: 0 });
	expect(box.querySelector('img')).toBe(image);
});

it('只认自己路径下的页面，同一个域名下的前台不算', () => {
	expect(match('/cms').page).toBe('posts');
	expect(match('/cms/').page).toBe('posts');
	expect(match(editPath('one'))).toEqual({ page: 'edit', id: 'one' });
	for (const path of ['/', '/about', '/posts/sea', '/cmsx', '/cms/posts'])
		expect(match(path).page, path).toBe('missing');
});

it('请求发到自己的路径下；登录后不会跳去前台，前台的链接照浏览器的来', async () => {
	history.replaceState(null, '', '/cms/login?next=%2Fposts%2Fsea%2F');
	const asked: string[] = [];
	const admin = createAdmin(window, async (input) => {
		asked.push(String(input));
		return Response.json({ authenticated: true, readerOrigin: location.origin });
	});
	await admin.check();
	expect(asked[0]).toBe('/cms/api/auth/session');
	expect(location.pathname).toBe('/cms/');
	const link = document.createElement('a');
	link.addEventListener('click', admin.click);
	function follow(href: string) {
		link.href = href;
		const event = new MouseEvent('click', { cancelable: true });
		link.dispatchEvent(event);
		return event.defaultPrevented;
	}
	expect(follow(paths.friends)).toBe(true);
	expect(location.pathname).toBe('/cms/friends');
	expect(follow('/posts/sea/')).toBe(false);
});
