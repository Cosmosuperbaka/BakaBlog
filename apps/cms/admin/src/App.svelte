<script lang="ts">
import Menu from '@lucide/svelte/icons/menu';
import { type Component, onMount } from 'svelte';
import { MediaQuery } from 'svelte/reactivity';
import Feedback from './components/Feedback.svelte';
import Masthead from './components/shell/Masthead.svelte';
import { type Screen, titles } from './components/shell/nav.ts';
import Sidebar from './components/shell/Sidebar.svelte';
import Button from './components/ui/Button.svelte';
import Confirmer from './components/ui/Confirmer.svelte';
import EmptyState from './components/ui/EmptyState.svelte';
import Skeleton from './components/ui/Skeleton.svelte';
import Spinner from './components/ui/Spinner.svelte';
import ThemeToggle from './components/ui/ThemeToggle.svelte';
import Toaster from './components/ui/Toaster.svelte';
import { paths } from './lib/admin.svelte.ts';
import { admin } from './lib/app.ts';
import Login from './pages/Login.svelte';

// 页面按路由懒加载：登录页之外的页面各自成块，进入时才取；文章编辑页带着编辑器，是最重的一块。
type Page = () => Promise<{ default: Component }>;
const pages = {
	dashboard: () => import('./pages/Dashboard.svelte'),
	posts: () => import('./pages/Posts.svelte'),
	trash: () => import('./pages/Posts.svelte'),
	notes: () => import('./pages/Notes.svelte'),
	albums: () => import('./pages/Albums.svelte'),
	projects: () => import('./pages/Projects.svelte'),
	friends: () => import('./pages/Friends.svelte'),
	pages: () => import('./pages/Pages.svelte'),
	tags: () => import('./pages/Tags.svelte'),
	library: () => import('./pages/Media.svelte'),
	comments: () => import('./pages/Comments.svelte'),
	site: () => import('./pages/SiteSettings.svelte'),
	deploySettings: () => import('./pages/DeploySettings.svelte'),
	guide: () => import('./pages/Guide.svelte'),
	tokens: () => import('./pages/Tokens.svelte'),
	deploy: () => import('./pages/Deploy.svelte'),
	activity: () => import('./pages/Activity.svelte'),
	backup: () => import('./pages/Backup.svelte'),
	edit: () => import('./pages/PostEdit.svelte'),
} satisfies Record<Screen | 'edit', Page>;
type PageKey = keyof typeof pages;

const route = $derived(admin.route);
// 编辑与历史版本都归在「文章」下。
const current = $derived<Screen | null>(
	route.page === 'edit' || route.page === 'revisions'
		? 'posts'
		: route.page === 'missing' || route.page === 'login'
			? null
			: route.page,
);
const heading = $derived(
	route.page === 'edit'
		? route.id
			? '编辑文章'
			: '新建文章'
		: route.page === 'revisions'
			? '历史版本'
			: current
				? titles[current]
				: '页面不存在',
);
// 当前要显示的页面；已经取回的组件留在这里，再次进入（或同页重新挂载）时不会闪出骨架。
const view = $derived<PageKey | null>(
	route.page === 'edit' || route.page === 'revisions' ? 'edit' : current,
);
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

const narrow = new MediaQuery('width < 68rem');
let drawer = $state<HTMLDialogElement>();

$effect(() => {
	document.title = admin.authenticated ? `${heading} · 忘却之庭` : '忘却之庭 · 后台';
});
// 换页时收起抽屉。
$effect(() => {
	void admin.version;
	drawer?.close();
});
onMount(() => {
	void admin.start();
});
</script>

<svelte:document onclick={admin.click} />
<svelte:window onpopstate={admin.pop} onbeforeunload={admin.beforeUnload} onfocus={() => admin.authenticated && admin.badge.load()} />

{#if admin.authenticated === null}
	<div class="checking">
		{#if admin.auth.error}
			<div class="checking-error">
				<Feedback task={admin.auth} retry={admin.check} />
			</div>
		{:else}
			<span class="pt-seal pt-seal--tall checking-seal" aria-hidden="true">庭主</span>
			<p role="status"><Spinner size="0.875rem" />正在确认登录</p>
		{/if}
	</div>
{:else if !admin.authenticated}
	<Login />
{:else}
	<div class="shell">
		{#if narrow.current}
			<header class="topbar">
				<Button variant="ghost" icon={Menu} label="打开导航" onclick={() => drawer?.showModal()} />
				<Masthead compact />
				<ThemeToggle />
			</header>
			<!-- 点在抽屉外的遮罩上收起；键盘用 Esc。 -->
			<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
			<dialog class="drawer" bind:this={drawer} aria-label="导航" onclick={(event) => event.target === drawer && drawer.close()}>
				<Sidebar {current} />
			</dialog>
		{:else}
			<aside class="side"><Sidebar {current} /></aside>
		{/if}
		<main class="main pt-sand">
			<div class="alerts">
				<Feedback task={admin.auth} quiet />
				<Feedback task={admin.badge.task} quiet />
			</div>
			{#key admin.version}
				<div class="page">
					<header class="page-head"><h1>{heading}</h1></header>
					{#if Current}
						<Current />
					{:else if failed}
						<EmptyState title="这一页没有载入" description="网络不太稳，或者后台刚刚更新过。">
							{#snippet actions()}<Button variant="primary" onclick={() => view && fetchPage(view)}>重试</Button>{/snippet}
						</EmptyState>
					{:else if view}
						<Skeleton rows={6} label="正在载入页面" />
					{:else}
						<EmptyState title="这里什么也没有" description="地址可能写错了，或者这一页已经移走。">
							{#snippet actions()}<Button variant="primary" href={paths.dashboard}>回到概览</Button>{/snippet}
						</EmptyState>
					{/if}
				</div>
			{/key}
		</main>
	</div>
{/if}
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
	.checking-seal {
		font-family: var(--f-display);
		font-size: 1.1rem;
		writing-mode: vertical-rl;
		animation: pt-stamp var(--t-3) var(--ease-settle) backwards;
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
		border-inline-end: 1px solid var(--line-strong);
	}
	.main {
		min-inline-size: 0;
		padding: var(--s-6) clamp(var(--s-5), 3vw, var(--s-8)) var(--s-9);
	}
	.alerts:not(:empty) {
		display: grid;
		gap: var(--s-2);
		max-inline-size: 80rem;
		margin: 0 auto var(--s-4);
	}
	/* 换页：新页面从下方一点点浮上来，不挡操作，也不做离场。 */
	.page {
		max-inline-size: 80rem;
		margin-inline: auto;
		animation: page-in var(--t-2) var(--ease-out);
	}
	@keyframes page-in {
		from {
			opacity: 0;
			transform: translateY(6px);
		}
	}
	.page-head {
		margin-block-end: var(--s-5);
	}
	h1 {
		font-size: var(--fs-3);
		font-weight: var(--w-display);
		letter-spacing: 0.14em;
	}
	.topbar {
		position: sticky;
		inset-block-start: 0;
		z-index: var(--z-masthead);
		display: flex;
		align-items: center;
		gap: var(--s-2);
		block-size: var(--topbar-h);
		padding-inline: var(--s-2) var(--s-3);
		border-block-end: 1px solid var(--line-strong);
		background-color: var(--paper-lo);
	}
	.topbar > :global(:last-child) {
		margin-inline-start: auto;
	}
	.drawer {
		inline-size: min(var(--sidebar-w), 85vw);
		max-inline-size: none;
		block-size: 100dvh;
		max-block-size: none;
		margin: 0;
		padding: 0;
		border: 0;
		border-inline-end: 1px solid var(--line-strong);
		box-shadow: var(--shadow-float);
		transform: translateX(-100%);
		transition:
			transform var(--t-2) var(--ease-out),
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
		background-color: light-dark(rgb(34 30 24 / 0.3), rgb(0 0 0 / 0.55));
	}
	@media (width < 68rem) {
		.shell {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: auto 1fr;
		}
		.main {
			padding-block-start: var(--s-5);
		}
	}
</style>
