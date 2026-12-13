<script lang="ts">
import Menu from '@lucide/svelte/icons/menu';
import { onMount } from 'svelte';
import { MediaQuery } from 'svelte/reactivity';
import Feedback from './components/Feedback.svelte';
import Masthead from './components/shell/Masthead.svelte';
import { type Screen, titles } from './components/shell/nav.ts';
import Sidebar from './components/shell/Sidebar.svelte';
import Button from './components/ui/Button.svelte';
import Confirmer from './components/ui/Confirmer.svelte';
import EmptyState from './components/ui/EmptyState.svelte';
import Spinner from './components/ui/Spinner.svelte';
import ThemeToggle from './components/ui/ThemeToggle.svelte';
import Toaster from './components/ui/Toaster.svelte';
import { paths } from './lib/admin.svelte.ts';
import { admin } from './lib/app.ts';
import Activity from './pages/Activity.svelte';
import Albums from './pages/Albums.svelte';
import Backup from './pages/Backup.svelte';
import Comments from './pages/Comments.svelte';
import Dashboard from './pages/Dashboard.svelte';
import Deploy from './pages/Deploy.svelte';
import DeploySettings from './pages/DeploySettings.svelte';
import Friends from './pages/Friends.svelte';
import Guide from './pages/Guide.svelte';
import Login from './pages/Login.svelte';
import Media from './pages/Media.svelte';
import Notes from './pages/Notes.svelte';
import Pages from './pages/Pages.svelte';
import PostEdit from './pages/PostEdit.svelte';
import Posts from './pages/Posts.svelte';
import Projects from './pages/Projects.svelte';
import SiteSettings from './pages/SiteSettings.svelte';
import Tags from './pages/Tags.svelte';
import Tokens from './pages/Tokens.svelte';

const screens = {
	dashboard: Dashboard,
	posts: Posts,
	trash: Posts,
	notes: Notes,
	albums: Albums,
	projects: Projects,
	friends: Friends,
	pages: Pages,
	tags: Tags,
	library: Media,
	comments: Comments,
	site: SiteSettings,
	deploySettings: DeploySettings,
	guide: Guide,
	tokens: Tokens,
	deploy: Deploy,
	activity: Activity,
	backup: Backup,
} satisfies Record<Screen, unknown>;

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
					{#if route.page === 'edit' || route.page === 'revisions'}
						<PostEdit />
					{:else if current}
						{@const Screen = screens[current]}
						<Screen />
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
