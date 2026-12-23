<script lang="ts">
import { fade } from 'svelte/transition';
import { glide, ms } from '../../components/ui/motion.ts';
import { type SlashItem, slashMenuId, slashOptionId } from '../slash.ts';
import type { Coords } from '../types.ts';
import { float } from './float.ts';

/** 斜杠菜单。焦点一直在正文里，选中的是哪一项由外层告诉可编辑元素，读屏才念得出来。 */
let {
	items,
	index,
	query,
	at,
	onpick,
	onhover,
}: {
	items: readonly SlashItem[];
	index: number;
	query: string;
	/** 斜杠此刻在窗口里的位置。 */
	at: () => Coords | null;
	onpick: (item: SlashItem) => void;
	onhover: (index: number) => void;
} = $props();

const uid = $props.id();
let list: HTMLDivElement | undefined = $state();
/** 相邻的同组条目排在一个组名下面；序号沿用整张清单里的。 */
const groups = $derived.by(() => {
	const runs: { name: string; options: { item: SlashItem; at: number }[] }[] = [];
	for (const [at, item] of items.entries()) {
		const last = runs.at(-1);
		if (last?.name === item.group) last.options.push({ item, at });
		else runs.push({ name: item.group, options: [{ item, at }] });
	}
	return runs;
});

$effect(() => {
	const el = list?.querySelector<HTMLElement>(`[data-index="${index}"]`);
	el?.scrollIntoView({ block: 'nearest' });
});
</script>

<!-- 没有对得上的写法时就不是列表框了，说明由外层的状态区念出来。 -->
<div
	class="menu"
	bind:this={list}
	role={items.length ? 'listbox' : 'presentation'}
	id={slashMenuId}
	aria-label={items.length ? '插入写法' : undefined}
	tabindex="-1"
	onmousedown={(e) => e.preventDefault()}
	out:fade={{ duration: ms('--t-1') }}
	{@attach glide('slash', '::before', '--t-1')}
	{@attach float(() => at(), 6)}
>
	{#each groups as { name, options }, i (options[0]?.item.id)}
		<div class="group" role="group" aria-labelledby={`${uid}-${i}`}>
			<div class="name" id={`${uid}-${i}`} role="presentation">{name}</div>
			{#each options as { item, at: order } (item.id)}
				<div
					class={['item', order === index && 'on']}
					role="option"
					id={slashOptionId(item)}
					data-index={order}
					aria-selected={order === index}
					tabindex="-1"
					onpointermove={() => order !== index && onhover(order)}
					onclick={() => onpick(item)}
					onkeydown={() => {}}
				>
					<span class="label">{item.label}</span>
					<span class="hint">{item.hint}</span>
				</div>
			{/each}
		</div>
	{:else}
		<p class="empty">没有和「{query}」对得上的写法，按 Esc 关闭。</p>
	{/each}
</div>

<style>
	.menu {
		position: fixed;
		z-index: var(--z-float);
		box-sizing: border-box;
		inline-size: 15rem;
		max-block-size: min(21.25rem, max(8rem, var(--room)));
		overflow-y: auto;
		overscroll-behavior: contain;
		padding-block: 0.375rem;
		border: 1px solid var(--ink);
		color: var(--ink);
		font-size: var(--fs-0);
		background: var(--paper);
		scrollbar-width: thin;
		animation: ui-rise var(--t-2) var(--ease-rise);
	}
	.group:not(:first-child) {
		margin-block-start: 0.375rem;
		border-block-start: 1px solid var(--line);
	}
	.name {
		padding: 0.5rem 0.875rem 0.25rem;
		color: var(--ink-soft);
		font-size: var(--fs--2);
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
