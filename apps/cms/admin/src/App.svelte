<script lang="ts">
import { onMount } from 'svelte';
import ConfirmDialog from './components/ConfirmDialog.svelte';
import Shell from './components/Shell.svelte';
import Toasts from './components/Toasts.svelte';
import { api, describe } from './lib/api.ts';
import { navigate, route, session, toast } from './lib/state.svelte.ts';
import Dashboard from './pages/Dashboard.svelte';
import Deploy from './pages/Deploy.svelte';
import Friends from './pages/Friends.svelte';
import Login from './pages/Login.svelte';
import Media from './pages/Media.svelte';
import Notes from './pages/Notes.svelte';
import NotFound from './pages/NotFound.svelte';
import PageEdit from './pages/PageEdit.svelte';
import PostEdit from './pages/PostEdit.svelte';
import Posts from './pages/Posts.svelte';
import SiteSettings from './pages/SiteSettings.svelte';
import Tokens from './pages/Tokens.svelte';

onMount(async () => {
	try {
		session.authenticated = (await api.session()).authenticated;
	} catch (error) {
		toast(describe(error), 'error');
		session.authenticated = false;
	}
});

// 站内链接走前端路由；带修饰键、新窗口或外部链接交还给浏览器。
// 页面路径不能用 /api、/media、/mcp 开头，这几个前缀归服务端。
function onClick(event: MouseEvent) {
	if (event.defaultPrevented || event.button !== 0) return;
	if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
	const anchor = (event.target as Element).closest('a');
	if (!anchor || anchor.target || anchor.hasAttribute('download')) return;
	const url = new URL(anchor.href);
	if (url.origin !== location.origin || url.pathname.startsWith('/media/')) return;
	event.preventDefault();
	navigate(url.pathname + url.search);
}

const segments = $derived(route.path.split('/').filter(Boolean));
</script>

<svelte:document onclick={onClick} />

{#if session.authenticated === null}
	<p class="boot loading">正在打开…</p>
{:else if !session.authenticated}
	<Login />
{:else}
	<Shell>
		{#key route.path}
			{#if segments.length === 0}
				<Dashboard />
			{:else if segments[0] === 'posts' && segments.length === 1}
				<Posts />
			{:else if segments[0] === 'posts' && segments.length === 2}
				<PostEdit id={segments[1] === 'new' ? null : (segments[1] ?? null)} />
			{:else if route.path === '/notes'}
				<Notes />
			{:else if route.path === '/library'}
				<Media />
			{:else if route.path === '/friends'}
				<Friends />
			{:else if route.path === '/pages/about'}
				<PageEdit key="about" />
			{:else if route.path === '/settings'}
				<SiteSettings />
			{:else if route.path === '/deploy'}
				<Deploy />
			{:else if route.path === '/tokens'}
				<Tokens />
			{:else}
				<NotFound />
			{/if}
		{/key}
	</Shell>
{/if}

<Toasts />
<ConfirmDialog />

<style>
	.boot {
		display: grid;
		place-items: center;
		min-height: 100dvh;
	}
</style>
