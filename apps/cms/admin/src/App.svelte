<script lang="ts">
import { type Component, onMount } from 'svelte';
import { MediaQuery } from 'svelte/reactivity';
import Feedback from './components/Feedback.svelte';
import LoginForm from './components/LoginForm.svelte';
import { type Screen, sectionOf, settingsTabs, titles } from './components/shell/nav.ts';
import PageHead from './components/shell/PageHead.svelte';
import Sidebar from './components/shell/Sidebar.svelte';
import { scrollToPlace } from './components/shell/scroll.ts';
import Button from './components/ui/Button.svelte';
import Confirmer from './components/ui/Confirmer.svelte';
import Dialog from './components/ui/Dialog.svelte';
import EmptyState from './components/ui/EmptyState.svelte';
import Skeleton from './components/ui/Skeleton.svelte';
import Tabs from './components/ui/Tabs.svelte';
import Toaster from './components/ui/Toaster.svelte';
import Waiting from './components/ui/Waiting.svelte';
import { paths } from './lib/admin.svelte.ts';
import { admin } from './lib/app.ts';
import Login from './pages/Login.svelte';

// 页面按路由懒加载：登录页之外的页面各自成块，进入时才取；文章编辑页带着编辑器，是最重的一块。
type Page = () => Promise<{ default: Component }>;
const pages = {
	posts: () => import('./pages/Posts.svelte'),
	trash: () => import('./pages/Posts.svelte'),
	friends: () => import('./pages/Friends.svelte'),
	comments: () => import('./pages/Comments.svelte'),
	about: () => import('./pages/About.svelte'),
	visits: () => import('./pages/Visits.svelte'),
	site: () => import('./pages/SiteSettings.svelte'),
	library: () => import('./pages/Media.svelte'),
	tokens: () => import('./pages/Tokens.svelte'),
	guide: () => import('./pages/Guide.svelte'),
	deploy: () => import('./pages/Deploy.svelte'),
	activity: () => import('./pages/Activity.svelte'),
	backup: () => import('./pages/Backup.svelte'),
	edit: () => import('./pages/PostEdit.svelte'),
} satisfies Record<Screen | 'edit', Page>;
type PageKey = keyof typeof pages;

const route = $derived(admin.route);
const editing = $derived(route.page === 'edit' || route.page === 'revisions');
const current = $derived.by((): Screen | null => {
	const { page } = route;
	return page === 'edit' || page === 'revisions' || page === 'missing' || page === 'login'
		? null
		: page;
});
const inSettings = $derived(current !== null && settingsTabs.includes(current));
const heading = $derived(
	editing
		? route.id
			? '编辑文章'
			: '新建文章'
		: current
			? inSettings
				? `${titles[current]} · 设置`
				: titles[current]
			: '页面不存在',
);
// 当前要显示的页面；已经取回的组件留在这里，再次进入（或同页重新挂载）时不会闪出骨架。
const view = $derived<PageKey | null>(editing ? 'edit' : current);
let loaded = $state.raw<Partial<Record<PageKey, Component>>>({});
let failed = $state<PageKey | null>(null);
const Current = $derived(view ? loaded[view] : undefined);

function fetchPage(key: PageKey) {
	failed = null;
	pages[key]().then(
		(module) => {
			loaded = { ...loaded, [key]: module.default };
		},
		() => {
			if (view === key) failed = key;
		},
	);
}
$effect(() => {
	if (view && !loaded[view]) fetchPage(view);
});

const narrow = new MediaQuery('width < 64rem');
let drawer = $state<HTMLDialogElement>();

$effect(() => {
	document.title = admin.authenticated ? `${heading} · BakaBlog 后台` : 'BakaBlog 后台';
});
// 换页时收起抽屉。
$effect(() => {
	void admin.version;
	drawer?.close();
});
// 新到的一页从顶端看起，返回的回到离开时的位置。
$effect(() => {
	void admin.version;
	if (Current) return scrollToPlace(admin.top);
});
onMount(() => {
	void admin.start();
});
</script>

<svelte:document onclick={admin.click} />
<svelte:window onpopstate={admin.pop} onbeforeunload={admin.beforeUnload} onfocus={admin.wake} />

{#snippet body()}
	{#if Current}
		<Current />
	{:else if failed}
		<EmptyState title="这一页没有载入" description="网络不太稳，或者后台刚刚更新过，刷新一下就好。">
			{#snippet actions()}<Button variant="primary" onclick={() => location.reload()}>刷新页面</Button>{/snippet}
		</EmptyState>
	{:else if view}
		<Skeleton rows={6} label="正在载入页面" />
	{:else}
		<PageHead title="页面不存在" />
		<EmptyState title="这里什么也没有" description="地址可能写错了，或者这一页已经移走。">
			{#snippet actions()}<Button variant="primary" href={paths.posts}>回到文章</Button>{/snippet}
		</EmptyState>
	{/if}
{/snippet}

{#if admin.authenticated === null}
	<div class="checking enter">
		{#if admin.auth.error}
			<div class="checking-error">
				<Feedback task={admin.auth} retry={admin.check} />
			</div>
		{:else}
			<p class="checking-brand" aria-hidden="true">BakaBlog</p>
			<p role="status"><Waiting />正在确认登录</p>
		{/if}
	</div>
{:else if !admin.authenticated}
	<Login />
{:else if editing}
	<!-- 编辑器自带顶栏，占满整个窗口。 -->
	{#key admin.version}{@render body()}{/key}
{:else}
	<div class="shell">
		{#if narrow.current}
			<header class="topbar">
				<button type="button" class="menu" aria-haspopup="dialog" onclick={() => drawer?.showModal()}>菜单</button>
				<a class="brand" href={paths.posts}>BakaBlog</a>
			</header>
			<!-- 点在抽屉外的遮罩上收起；键盘用 Esc。 -->
			<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
			<dialog class="drawer" bind:this={drawer} aria-label="导航" onclick={(event) => event.target === drawer && drawer.close()}>
				<Sidebar current={current && sectionOf(current)} />
			</dialog>
		{:else}
			<aside class="side"><Sidebar current={current && sectionOf(current)} /></aside>
		{/if}
		<main class="main">
			<div class="alerts">
				{#if !admin.expired}<Feedback task={admin.auth} quiet />{/if}
				<Feedback task={admin.summary.task} quiet />
			</div>
			{#if inSettings && current}
				<!-- 设置下的各页共用一个题头，换页时题头不动，只有页签的红线滑过去。 -->
				<div class="page enter">
					<PageHead title="设置">
						<div class="settings-tabs">
							<Tabs label="设置" current={current} items={settingsTabs.map((key) => ({ key, label: titles[key], href: paths[key] }))} />
						</div>
					</PageHead>
				</div>
			{/if}
			{#key admin.version}
				<div class="page enter">{@render body()}</div>
			{/key}
		</main>
	</div>
{/if}
<!-- 中途过期：盖在原来的页面上，写到一半的东西都还在下面。 -->
<Dialog
	bind:open={() => admin.expired, (open) => open || admin.postpone()}
	size="sm"
	title="登录已过期"
	description="页面还在原处，没保存的也没有丢。重新登录后接着用。"
	busy={admin.auth.busy}
>
	{#if admin.expired}<LoginForm action="登录" />{/if}
</Dialog>
<Confirmer />
<Toaster />

<style>
	.checking {
		display: grid;
		place-content: center;
		justify-items: center;
		gap: var(--s-4);
		min-block-size: 100dvh;
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	.checking p {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
	}
	.checking-brand {
		color: var(--ink);
		font-family: var(--f-latin);
		font-weight: 900;
		font-style: italic;
		font-size: var(--fs-4);
		line-height: 1;
	}
	.checking > .checking-brand {
		animation: ui-press var(--t-rise) var(--ease-rise);
	}
	.checking-error {
		inline-size: min(28rem, calc(100vw - 2rem));
	}
	.shell {
		display: grid;
		grid-template-columns: var(--sidebar-w) minmax(0, 1fr);
		min-block-size: 100dvh;
	}
	.side {
		position: sticky;
		inset-block-start: 0;
		block-size: 100dvh;
		border-inline-end: var(--rule);
		animation: ui-appear var(--t-3) var(--ease-rise);
	}
	.main {
		min-inline-size: 0;
		padding: 2.25rem clamp(1.25rem, 4vw, 3.5rem) var(--s-8);
	}
	.alerts {
		max-inline-size: 72rem;
		margin-inline: auto;
	}
	.alerts > :global(*) {
		margin-block-end: var(--s-3);
	}
	.page {
		max-inline-size: 72rem;
		margin-inline: auto;
	}
	.settings-tabs {
		margin-block-start: var(--s-4);
	}
	.topbar {
		position: sticky;
		inset-block-start: 0;
		z-index: var(--z-float);
		display: flex;
		align-items: center;
		gap: var(--s-3);
		block-size: 3.25rem;
		padding-inline: var(--s-2) var(--s-4);
		border-block-end: var(--rule);
		background-color: var(--paper-lo);
	}
	.menu {
		block-size: var(--ctl-h);
		padding-inline: var(--s-3);
		border: 0;
		background: none;
		font-family: var(--f-bold);
		font-weight: 700;
		cursor: pointer;
	}
	.brand {
		font-family: var(--f-latin);
		font-weight: 900;
		font-style: italic;
		font-size: 1.375rem;
		text-decoration: none;
	}
	.drawer {
		inline-size: min(var(--sidebar-w), 85vw);
		max-inline-size: none;
		block-size: 100dvh;
		max-block-size: none;
		margin: 0;
		padding: 0;
		border: 0;
		border-inline-end: var(--rule);
		background: none;
		transform: translateX(-100%);
		transition:
			transform var(--t-2) var(--ease-rise),
			overlay var(--t-2) allow-discrete,
			display var(--t-2) allow-discrete;
	}
	.drawer[open] {
		transform: none;
	}
	@starting-style {
		.drawer[open] {
			transform: translateX(-100%);
		}
	}
	.drawer::backdrop {
		background-color: var(--veil);
		opacity: 0;
		transition:
			opacity var(--t-2) var(--ease-rise),
			overlay var(--t-2) allow-discrete,
			display var(--t-2) allow-discrete;
	}
	.drawer[open]::backdrop {
		opacity: 1;
	}
	@starting-style {
		.drawer[open]::backdrop {
			opacity: 0;
		}
	}
	@media (width < 64rem) {
		.shell {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: auto 1fr;
		}
		.main {
			padding-block-start: var(--s-5);
		}
	}
</style>
