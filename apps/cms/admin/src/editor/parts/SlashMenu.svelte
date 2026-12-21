<script lang="ts">
import { fade } from 'svelte/transition';
import { glide, ms } from '../../components/ui/motion.ts';
import type { SlashItem } from '../slash.ts';
import type { Coords } from '../types.ts';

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
	coords: Coords;
	onpick: (item: SlashItem) => void;
	onhover: (index: number) => void;
} = $props();

let list: HTMLDivElement | undefined = $state();
const MAX_H = 340;
const above = $derived(coords.bottom + MAX_H + 16 > window.innerHeight && coords.top > MAX_H);
const left = $derived(Math.max(8, Math.min(coords.left - 8, window.innerWidth - 256)));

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
	out:fade={{ duration: ms('--t-1') }}
	{@attach glide('slash', '::before', '--t-1')}
>
	{#if items.length === 0}
		<p class="empty">没有和「{query}」对得上的写法，按 Esc 关闭。</p>
	{:else}
		{#each items as item, i (item.id)}
			{#if i === 0 || items[i - 1]?.group !== item.group}
				<div class="group" role="presentation">{item.group}</div>
			{/if}
			<div
				class={['item', i === index && 'on']}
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
</div>

<style>
	.menu {
		position: fixed;
		z-index: var(--z-float);
		box-sizing: border-box;
		inline-size: 15rem;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding-block: 0.375rem;
		border: 1px solid var(--ink);
		color: var(--ink);
		font-size: var(--fs-0);
		background: var(--paper);
		box-shadow: 6px 6px 0 var(--paper-lo);
		scrollbar-width: thin;
		animation: ui-rise var(--t-2) var(--ease-rise);
	}
	.menu.above {
		translate: 0 -100%;
	}
	.group {
		padding: 0.5rem 0.875rem 0.25rem;
		color: var(--ink-soft);
		font-size: var(--fs--2);
	}
	.group:not(:first-child) {
		margin-block-start: 0.375rem;
		border-block-start: 1px solid var(--line);
	}
	.item {
		position: relative;
		isolation: isolate;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		min-block-size: 2.375rem;
		padding-inline: 0.875rem;
		cursor: pointer;
	}
	.on {
		font-family: var(--f-bold);
		font-weight: 700;
	}
	.on::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		background: var(--paper-lo);
	}
	.label {
		white-space: nowrap;
	}
	.hint {
		overflow: hidden;
		color: var(--ink-soft);
		font-family: var(--f-mono);
		font-size: var(--fs--2);
		font-weight: 400;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.empty {
		margin: 0;
		padding: 0.5rem 0.875rem;
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
</style>
