<script lang="ts">
import type { SlashItem } from '../slash.ts';

let {
	items,
	index,
	query,
	coords,
	onpick,
	onhover,
}: {
	items: readonly SlashItem[];
	index: number;
	query: string;
	coords: { left: number; top: number; bottom: number };
	onpick: (item: SlashItem) => void;
	onhover: (index: number) => void;
} = $props();

let list: HTMLDivElement | undefined = $state();
const MAX_H = 340;
const above = $derived(coords.bottom + MAX_H + 16 > window.innerHeight && coords.top > MAX_H);
const left = $derived(Math.max(8, Math.min(coords.left - 8, window.innerWidth - 296)));

$effect(() => {
	const el = list?.querySelector<HTMLElement>(`[data-index="${index}"]`);
	el?.scrollIntoView({ block: 'nearest' });
});
</script>

<div
	class="menu"
	class:above
	style:left="{left}px"
	style:top="{above ? coords.top - 6 : coords.bottom + 6}px"
	style:max-block-size="{MAX_H}px"
	bind:this={list}
	role="listbox"
	id="slash-menu"
	aria-label="插入写法"
	tabindex="-1"
	onmousedown={(e) => e.preventDefault()}
>
	{#if items.length === 0}
		<p class="empty">没有和「{query}」对得上的写法，按 Esc 关闭。</p>
	{:else}
		{#each items as item, i (item.id)}
			{#if i === 0 || items[i - 1]?.group !== item.group}
				<div class="group" role="presentation">{item.group}</div>
			{/if}
			<div
				class="item"
				role="option"
				id="slash-{item.id}"
				data-index={i}
				aria-selected={i === index}
				tabindex="-1"
				onpointermove={() => i !== index && onhover(i)}
				onclick={() => onpick(item)}
				onkeydown={() => {}}
			>
				<span class="label">{item.label}</span>
				<span class="hint">{item.hint}</span>
			</div>
		{/each}
	{/if}
	<div class="foot" aria-hidden="true">↑↓ 选择 · 回车插入 · Esc 关闭</div>
</div>

<style>
	.menu {
		position: fixed;
		z-index: var(--z-float);
		inline-size: 18rem;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: var(--s-1);
		border: 1px solid var(--line);
		border-radius: var(--r-ctl);
		background: var(--chalk-hi);
		box-shadow: var(--shadow-float);
		color: var(--ink);
		font-family: var(--f-serif);
		font-size: var(--fs--1);
		transform-origin: top left;
		animation: menu-in var(--t-1) var(--ease-out);
	}
	.menu.above {
		translate: 0 -100%;
		transform-origin: bottom left;
	}
	.group {
		padding: var(--s-2) var(--s-2) var(--s-1);
		color: var(--ink-faint);
		font-size: var(--fs--2);
		letter-spacing: 0.12em;
	}
	.group:not(:first-child) {
		margin-block-start: var(--s-1);
		border-block-start: 1px solid var(--line);
	}
	.item {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--s-3);
		padding: 0.3rem var(--s-2);
		border-radius: calc(var(--r-ctl) - 1px);
		cursor: pointer;
		transition: background-color var(--t-1) var(--ease-out);
	}
	.item[aria-selected='true'] {
		background: var(--chalk-lo);
		box-shadow: inset 2px 0 0 var(--accent);
	}
	.label {
		white-space: nowrap;
	}
	.hint {
		overflow: hidden;
		color: var(--ink-faint);
		font-family: var(--f-kai);
		font-size: var(--fs--2);
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.empty {
		margin: 0;
		padding: var(--s-3) var(--s-2);
		color: var(--ink-soft);
		font-family: var(--f-kai);
	}
	.foot {
		position: sticky;
		bottom: calc(-1 * var(--s-1));
		margin: var(--s-1) calc(-1 * var(--s-1)) calc(-1 * var(--s-1));
		padding: var(--s-1) var(--s-3);
		border-block-start: 1px solid var(--line);
		background: var(--chalk-hi);
		color: var(--ink-faint);
		font-size: var(--fs--2);
	}
	@keyframes menu-in {
		from {
			opacity: 0;
			scale: 0.98;
		}
	}
</style>
