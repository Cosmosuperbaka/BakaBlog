<script lang="ts">
import ExternalLink from '@lucide/svelte/icons/external-link';
import LogOut from '@lucide/svelte/icons/log-out';
import { paths } from '../../lib/admin.svelte.ts';
import { admin } from '../../lib/app.ts';
import Badge from '../ui/Badge.svelte';
import ThemeToggle from '../ui/ThemeToggle.svelte';
import Masthead from './Masthead.svelte';
import { groups, type Screen, titles } from './nav.ts';

/** 侧栏：题头、分组导航、底部的昼夜、前台与退出。宽窗口常驻，窄窗口装进抽屉。 */
let { current }: { current: Screen | null } = $props();
const site = import.meta.env.VITE_SITE_URL;
const pending = $derived(admin.badge.count ?? 0);
</script>

<div class="sidebar">
	<Masthead />
	<nav class="nav" aria-label="管理界面">
		{#each groups as group (group.label)}
			<div class="group">
				<p class="label" id={`nav-${group.label}`}>{group.label}</p>
				<ul aria-labelledby={`nav-${group.label}`}>
					{#each group.items as item (item.key)}
						<li>
							<a class={['link', current === item.key && 'on']} href={paths[item.key]} aria-current={current === item.key ? 'page' : undefined}>
								<item.icon size={16} strokeWidth={1.6} aria-hidden="true" />
								<span class="text">{titles[item.key]}</span>
								{#if item.key === 'comments' && pending > 0}
									<Badge tone="danger" count><span class="sr-only">待审 </span>{pending}</Badge>
								{/if}
							</a>
						</li>
					{/each}
				</ul>
			</div>
		{/each}
	</nav>
	<div class="foot">
		<ThemeToggle withLabel />
		{#if site}
			<a class="tool" href={site} target="_blank" rel="noopener">
				<ExternalLink size={15} strokeWidth={1.6} aria-hidden="true" />前台
			</a>
		{/if}
		<button type="button" class="tool" disabled={admin.auth.busy} onclick={admin.logout}>
			<LogOut size={15} strokeWidth={1.6} aria-hidden="true" />退出
		</button>
	</div>
</div>

<style>
	.sidebar {
		display: flex;
		flex-direction: column;
		block-size: 100%;
		background-color: var(--paper-lo);
	}
	.nav {
		flex: 1;
		overflow-y: auto;
		padding: var(--s-2) var(--s-3) var(--s-3);
		scrollbar-width: thin;
	}
	.group + .group {
		margin-block-start: var(--s-2);
	}
	.label {
		padding: var(--s-2) var(--s-3) 0.2rem;
		color: var(--ink-soft);
		font-family: var(--f-kai);
		font-size: var(--fs--2);
		letter-spacing: 0.3em;
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.link {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.65rem;
		min-block-size: 1.875rem;
		padding-inline: var(--s-3) var(--s-2);
		border-radius: var(--r-ctl);
		color: var(--ink-soft);
		text-decoration: none;
		letter-spacing: 0.06em;
		transition:
			background-color var(--t-1) var(--ease-out),
			color var(--t-1) var(--ease-out);
	}
	.link :global(svg) {
		flex: none;
	}
	.text {
		flex: 1;
	}
	.link:hover {
		background-color: var(--hover);
		color: var(--ink);
	}
	/* 当前页：抬起的纸，左边一道朱砂的短线，像书页里夹的签。 */
	.on,
	.on:hover {
		background-color: var(--paper-hi);
		color: var(--ink);
		box-shadow: 0 0 0 1px var(--line);
	}
	.on::before {
		content: "";
		position: absolute;
		inset-block: 0.5rem;
		inset-inline-start: -1px;
		inline-size: 2px;
		border-radius: 1px;
		background-color: var(--cinnabar);
	}
	.link:focus-visible {
		outline-offset: -2px;
	}
	.foot {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--s-1);
		padding: var(--s-2) var(--s-3);
		border-block-start: 1px solid var(--line);
	}
	.tool {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		block-size: var(--ctl-h);
		padding-inline: 0.6rem;
		border: 0;
		border-radius: var(--r-ctl);
		background: none;
		color: var(--ink-soft);
		font-size: var(--fs--1);
		letter-spacing: 0.08em;
		text-decoration: none;
		cursor: pointer;
	}
	.tool:last-child {
		margin-inline-start: auto;
	}
	.tool:hover:not(:disabled) {
		background-color: var(--hover);
		color: var(--ink);
	}
	.tool:disabled {
		cursor: progress;
		opacity: 0.6;
	}
</style>
