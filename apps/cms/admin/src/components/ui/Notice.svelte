<script lang="ts">
import CircleAlert from '@lucide/svelte/icons/circle-alert';
import CircleCheck from '@lucide/svelte/icons/circle-check';
import Info from '@lucide/svelte/icons/info';
import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
import type { Snippet } from 'svelte';
import { fold } from './motion.ts';

/**
 * 页内提示条：出错、警告、成功、说明。出错用 role="alert" 立即播报，其余是 status。
 * 文案写清发生了什么、怎么办；可以在 actions 里放「重试」之类的按钮。
 */
let {
	tone = 'info',
	title,
	/** 页面上一直都在的说明：不是新冒出来的，不展开。 */
	still = false,
	actions,
	children,
}: {
	tone?: 'info' | 'ok' | 'warn' | 'danger' | undefined;
	title?: string | undefined;
	still?: boolean | undefined;
	actions?: Snippet | undefined;
	children?: Snippet | undefined;
} = $props();

const icons = { info: Info, ok: CircleCheck, warn: TriangleAlert, danger: CircleAlert };
const Icon = $derived(icons[tone]);
</script>

<div class={['notice', tone]} role={tone === 'danger' ? 'alert' : 'status'} data-own-motion transition:fold={{ still }}>
	<Icon size={17} strokeWidth={1.7} aria-hidden="true" />
	<div class="content">
		{#if title}<p class="title">{title}</p>{/if}
		{#if children}<div class="text">{@render children()}</div>{/if}
	</div>
	{#if actions}<div class="actions">{@render actions()}</div>{/if}
</div>

<style>
	.notice {
		--tone: var(--ink-soft);
		--tint: var(--paper-lo);
		display: flex;
		align-items: flex-start;
		gap: 0.65rem;
		padding: 0.7rem 0.9rem;
		border: 1px solid color-mix(in oklab, var(--tone) 35%, transparent);
		border-inline-start: 3px solid var(--tone);
		background-color: var(--tint);
		color: var(--ink);
	}
	.ok {
		--tone: var(--green);
		--tint: var(--tint-ok);
	}
	.warn {
		--tone: var(--ochre);
		--tint: var(--tint-warn);
	}
	.danger {
		--tone: var(--red);
		--tint: var(--red-wash);
	}
	.notice > :global(svg) {
		flex: none;
		margin-block-start: 0.2em;
		color: var(--tone);
	}
	.content {
		flex: 1;
		display: grid;
		gap: 0.2rem;
		min-inline-size: 0;
	}
	.title {
		color: var(--tone);
		letter-spacing: 0.04em;
	}
	.text {
		color: var(--ink-soft);
		font-size: var(--fs--1);
		line-height: 1.6;
	}
	.title + .text {
		color: var(--ink-soft);
	}
	.content:not(:has(.title)) .text {
		color: var(--ink);
		font-size: var(--fs-0);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--s-2);
		flex: none;
		align-self: center;
	}
</style>
