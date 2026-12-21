<script lang="ts">
import type { Snippet } from 'svelte';

/** 每页的题头：大字页题，右边是这一页的主要动作，下沿一道双线。 */
let {
	title,
	actions,
	children,
}: { title: string; actions?: Snippet | undefined; children?: Snippet | undefined } = $props();
</script>

<header class="head">
	<div class="row">
		<h1>{title}</h1>
		{#if actions}<div class="actions">{@render actions()}</div>{/if}
	</div>
	{#if children}{@render children()}{/if}
</header>

<style>
	.head {
		margin-block-end: var(--s-5);
	}
	.row {
		position: relative;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--s-4);
		padding-block-end: calc(1.25rem + 3px);
	}
	.row::after {
		content: "";
		position: absolute;
		inset-inline: 0;
		inset-block-end: 0;
		border-block-end: var(--rule-double);
		transform-origin: 0 50%;
		animation: ui-draw var(--t-rise) var(--ease-slide);
	}
	h1 {
		font-size: var(--fs-4);
		line-height: 1.1;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.625rem;
	}
	@media (width < 40rem) {
		h1 {
			font-size: var(--fs-3);
		}
	}
</style>
