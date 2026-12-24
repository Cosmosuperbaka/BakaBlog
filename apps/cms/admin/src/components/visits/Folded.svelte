<script lang="ts" generics="Item">
import { type Snippet, tick } from 'svelte';

/** 长名单先列前几项，余下的收成一行。每一项的元素标上 data-row 与 tabindex="-1"，展开后焦点落到刚露出来的第一项。 */
let {
	items,
	few,
	unit,
	children,
}: { items: Item[]; few: number; unit: string; children: Snippet<[Item[]]> } = $props();

let open = $state(false);
let box: HTMLElement;
// 只多出一项时，收起来也省不下地方。
const shown = $derived(open || items.length <= few + 1 ? items : items.slice(0, few));

async function show() {
	open = true;
	await tick();
	box.querySelectorAll<HTMLElement>('[data-row]')[few]?.focus();
}
</script>

<div bind:this={box}>
	{@render children(shown)}
	{#if shown.length < items.length}
		<button type="button" onclick={show}>还有 {items.length - shown.length} {unit}</button>
	{/if}
</div>

<style>
	button {
		min-block-size: var(--ctl-h);
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink-soft);
		font-size: var(--fs--1);
		text-decoration: underline 1px var(--red);
		text-underline-offset: 0.3em;
		cursor: pointer;
		transition: color var(--t-1) var(--ease-rise);
	}
	button:hover {
		color: var(--red);
	}
</style>
