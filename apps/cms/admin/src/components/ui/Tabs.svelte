<script lang="ts" generics="Key extends string">
import Count from './Count.svelte';
import { glide } from './motion.ts';

/**
 * 页签：一排加粗的字，当前项朱红并压一道下划线。
 * 给 href 时是导航链接（设置下的各页），否则是筛选按钮（文章的状态）。
 */
type Item = { key: Key; label: string; count?: number | undefined; href?: string | undefined };
let {
	items,
	current,
	label,
	onselect,
}: {
	items: readonly Item[];
	current: Key;
	label: string;
	onselect?: ((key: Key) => void) | undefined;
} = $props();
</script>

<nav class="tabs" aria-label={label} {@attach glide(`tabs:${label}`, '::after')}>
	{#each items as item (item.key)}
		{@const on = item.key === current}
		{#if item.href !== undefined}
			<a class={['tab', on && 'on']} href={item.href} aria-current={on ? 'page' : undefined}>
				{item.label}{#if item.count !== undefined}<span class="latin count"><Count value={item.count} /></span>{/if}
			</a>
		{:else}
			<button type="button" class={['tab', on && 'on']} aria-pressed={on} onclick={() => onselect?.(item.key)}>
				{item.label}{#if item.count !== undefined}<span class="latin count"><Count value={item.count} /></span>{/if}
			</button>
		{/if}
	{/each}
</nav>

<style>
	.tabs {
		display: flex;
		flex-wrap: wrap;
		gap: var(--s-2) 1.375rem;
	}
	.tab {
		position: relative;
		display: inline-flex;
		align-items: baseline;
		gap: 0.35em;
		min-block-size: 2.25rem;
		padding: 0.4rem 0 calc(0.25rem + 2px);
		border: 0;
		background: none;
		font-family: var(--f-bold);
		font-weight: 700;
		font-size: var(--fs--1);
		text-decoration: none;
		cursor: pointer;
		transition: color var(--t-1) var(--ease-rise);
	}
	.tab:hover {
		color: var(--red);
	}
	.on {
		color: var(--red);
	}
	.on::after {
		content: "";
		position: absolute;
		inset-inline: 0;
		inset-block-end: 0;
		block-size: 2px;
		background-color: var(--red);
	}
	.count {
		font-weight: 400;
	}
	@media (forced-colors: active) {
		.on:not(:focus-visible) {
			outline: 0;
		}
		.on::after {
			background-color: Highlight;
		}
	}
</style>
