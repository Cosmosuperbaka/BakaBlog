<script lang="ts">
import type { Snippet } from 'svelte';

/** 概览上的一格统计：大数字、名目，下面一行细目；给了 href 整格可点。 */
let {
	label,
	value,
	href,
	children,
}: { label: string; value: number; href?: string | undefined; children?: Snippet | undefined } =
	$props();
</script>

<svelte:element this={href ? 'a' : 'div'} class={['stat', href && 'link']} {href}>
	<span class="label">{label}</span>
	<span class="value num">{value.toLocaleString('zh-CN')}</span>
	{#if children}<span class="detail">{@render children()}</span>{/if}
</svelte:element>

<style>
	.stat {
		display: grid;
		align-content: start;
		gap: var(--s-1);
		padding: var(--s-4) var(--s-5);
		border: 1px solid var(--line);
		border-radius: var(--r-ctl);
		background-color: var(--paper);
		color: inherit;
		text-decoration: none;
	}
	.link {
		transition:
			border-color var(--t-fast) var(--ease-out),
			background-color var(--t-fast) var(--ease-out);
	}
	.link:hover {
		border-color: var(--gold-line);
		background-color: var(--paper-hi);
	}
	.label {
		color: var(--ink-soft);
		font-size: var(--fs--1);
		letter-spacing: 0.08em;
	}
	.value {
		font-family: var(--f-display);
		font-size: var(--fs-3);
		line-height: 1.15;
	}
	.detail {
		color: var(--ink-soft);
		font-size: var(--fs--2);
	}
</style>
