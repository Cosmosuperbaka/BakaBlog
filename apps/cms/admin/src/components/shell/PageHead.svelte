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
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--s-4);
		padding-block-end: 1.25rem;
		border-block-end: var(--rule-double);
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
