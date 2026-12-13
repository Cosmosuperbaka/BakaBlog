<script lang="ts">
import type { Snippet } from 'svelte';

/**
 * 正文编辑区的外框。目前里面是 Body 的普通文本框，借这里把标签与文本框排成控件的样子；
 * Body 换成编辑器之后，里面不再有 label 与 textarea，这些规则自然不起作用。
 */
let { children }: { children: Snippet } = $props();
</script>

<div class="box">{@render children()}</div>

<style>
	.box :global(label) {
		display: grid;
		gap: 0.4rem;
		color: var(--ink);
		font-size: var(--fs--1);
		font-weight: 600;
	}
	.box :global(textarea) {
		inline-size: 100%;
		min-block-size: 14rem;
		padding: 0.6rem 0.75rem;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-ctl);
		background-color: var(--paper-hi);
		color: var(--ink);
		font: inherit;
		font-size: var(--fs-ui);
		font-weight: 400;
		line-height: 1.7;
		resize: vertical;
		box-shadow: inset 0 1px 2px light-dark(rgb(70 48 10 / 0.06), rgb(0 0 0 / 0.25));
	}
	.box :global(textarea:focus) {
		border-color: var(--focus);
		outline: 1px solid var(--focus);
	}
</style>
