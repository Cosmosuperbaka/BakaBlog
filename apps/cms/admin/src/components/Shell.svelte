<script lang="ts">
import type { Snippet } from 'svelte';
import { api, describe } from '../lib/api.ts';
import { route, session, toast } from '../lib/state.svelte.ts';

const { children }: { children: Snippet } = $props();

const groups = [
	{
		name: '内容',
		links: [
			{ href: '/', label: '概览' },
			{ href: '/posts', label: '文章' },
			{ href: '/notes', label: '短记' },
			{ href: '/library', label: '媒体' },
		],
	},
	{
		name: '站点',
		links: [
			{ href: '/pages/about', label: '关于页' },
			{ href: '/friends', label: '友链' },
			{ href: '/settings', label: '站点设置' },
		],
	},
	{
		name: '接入',
		links: [
			{ href: '/deploy', label: '部署' },
			{ href: '/tokens', label: '令牌与 MCP' },
		],
	},
];

const isCurrent = (href: string) =>
	href === '/' ? route.path === '/' : route.path === href || route.path.startsWith(`${href}/`);

let dark = $state(document.documentElement.dataset.theme === 'dark');
function toggleTheme() {
	const apply = () => {
		dark = !dark;
		document.documentElement.dataset.theme = dark ? 'dark' : 'light';
		localStorage.setItem('theme', dark ? 'dark' : 'light');
	};
	if (document.startViewTransition) document.startViewTransition(apply);
	else apply();
}

async function logout() {
	try {
		await api.logout();
		session.authenticated = false;
	} catch (error) {
		toast(describe(error), 'error');
	}
}
</script>

<div class="shell">
	<aside class="side">
		<a class="masthead" href="/" aria-label="忘却之庭后台，回到概览">
			<span class="masthead-title">忘却之庭</span>
			<span class="masthead-sub kai">后台</span>
		</a>
		<nav aria-label="后台导航">
			{#each groups as group}
				<div class="group">
					<p class="group-name">{group.name}</p>
					<ul>
						{#each group.links as link}
							<li>
								<a href={link.href} aria-current={isCurrent(link.href) ? 'page' : undefined}>
									{link.label}
								</a>
							</li>
						{/each}
					</ul>
				</div>
			{/each}
		</nav>
		<div class="foot">
			<button class="btn quiet small" onclick={toggleTheme}>{dark ? '日间' : '夜间'}</button>
			<button class="btn quiet small" onclick={logout}>退出登录</button>
		</div>
	</aside>
	<main>
		{@render children()}
	</main>
</div>

<style>
	.shell {
		display: grid;
		grid-template-columns: 13.5rem minmax(0, 1fr);
		min-height: 100dvh;
	}
	.side {
		position: sticky;
		top: 0;
		height: 100dvh;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 1.8rem;
		padding: 1.8rem 1.4rem 1.2rem;
		border-right: 1px solid var(--rule);
		background: var(--paper-sunk);
	}
	.masthead {
		display: flex;
		gap: 0.5rem;
		text-decoration: none;
		align-items: flex-start;
	}
	.masthead-title {
		writing-mode: vertical-rl;
		font-weight: 900;
		font-size: 1.5rem;
		line-height: 1;
		letter-spacing: 0.16em;
		transition: color var(--fast) ease;
	}
	.masthead-sub {
		writing-mode: vertical-rl;
		color: var(--ink-soft);
		letter-spacing: 0.3em;
		font-size: var(--step--1);
		padding-top: 0.2em;
	}
	.masthead:hover .masthead-title {
		color: var(--tech);
	}
	nav {
		display: grid;
		gap: 1.3rem;
	}
	.group-name {
		font-size: var(--step--1);
		color: var(--ink-soft);
		letter-spacing: 0.3em;
		margin-bottom: 0.3rem;
	}
	nav a {
		position: relative;
		display: block;
		padding: 0.22rem 0 0.22rem 0.9rem;
		text-decoration: none;
		letter-spacing: 0.06em;
		color: var(--ink-soft);
		transition:
			color var(--fast) ease,
			padding-left var(--base) var(--ease-out);
	}
	nav a::before {
		content: '';
		position: absolute;
		left: 0;
		top: 0.35rem;
		bottom: 0.35rem;
		width: 2px;
		background: var(--ink);
		scale: 1 0;
		transition: scale var(--base) var(--ease-out);
	}
	nav a:hover {
		color: var(--ink);
		padding-left: 1.1rem;
	}
	nav a[aria-current='page'] {
		color: var(--ink);
		font-weight: 700;
	}
	nav a[aria-current='page']::before {
		scale: 1 1;
	}
	.foot {
		margin-top: auto;
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem;
		margin-left: -0.5rem;
	}
	main {
		padding: 2.4rem clamp(1.2rem, 4vw, 3.5rem) 5rem;
		min-width: 0;
	}

	@media (max-width: 52em) {
		.shell {
			grid-template-columns: minmax(0, 1fr);
		}
		.side {
			position: static;
			height: auto;
			flex-direction: row;
			align-items: center;
			gap: 1rem;
			padding: 0.7rem 1rem;
			border-right: 0;
			border-bottom: 1px solid var(--rule);
			overflow-x: auto;
		}
		.masthead-title {
			writing-mode: horizontal-tb;
			font-size: 1.05rem;
			white-space: nowrap;
		}
		.masthead-sub,
		.group-name {
			display: none;
		}
		nav,
		nav ul {
			display: flex;
			gap: 0.2rem;
		}
		nav a {
			white-space: nowrap;
			padding: 0.2rem 0.6rem;
		}
		nav a:hover {
			padding-left: 0.6rem;
		}
		nav a::before {
			top: auto;
			bottom: 0;
			left: 0.6rem;
			right: 0.6rem;
			width: auto;
			height: 2px;
			scale: 0 1;
		}
		.foot {
			margin: 0 0 0 auto;
			flex-wrap: nowrap;
		}
		.foot .btn {
			white-space: nowrap;
		}
	}
</style>
