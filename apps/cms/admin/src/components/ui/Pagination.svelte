<script lang="ts">
import ChevronLeft from '@lucide/svelte/icons/chevron-left';
import ChevronRight from '@lucide/svelte/icons/chevron-right';
import Button from './Button.svelte';
import Count from './Count.svelte';
import { glide } from './motion.ts';

/**
 * 分页：上一页、页码（两端与当前页附近，其余折成省略号）、下一页，左边是总数。
 * 只管显示与回调；接 PagedList 时用 components/Pager.svelte。
 */
let {
	page,
	pages,
	total,
	busy = false,
	onchange,
}: {
	page: number;
	pages: number;
	total?: number | undefined;
	busy?: boolean | undefined;
	onchange: (page: number) => void;
} = $props();

const uid = $props.id();
const items = $derived.by(() => {
	const shown = new Set([1, pages, page - 1, page, page + 1]);
	const list: (number | 'gap')[] = [];
	let last = 0;
	for (let n = 1; n <= pages; n++) {
		if (!shown.has(n)) continue;
		if (n - last > 1) list.push(n - last === 2 ? n - 1 : 'gap');
		list.push(n);
		last = n;
	}
	return list;
});
</script>

<nav class="pager" aria-label="分页">
	{#if total !== undefined}<span class="total">共 <span class="num"><Count value={total} /></span> 条</span>{/if}
	<div class="pages" {@attach glide(`pages:${uid}`, '::before')}>
		<Button variant="ghost" size="sm" icon={ChevronLeft} label="上一页" disabled={busy || page <= 1} onclick={() => onchange(page - 1)} />
		{#each items as item, index (item === 'gap' ? `gap-${index}` : item)}
			{#if item === 'gap'}
				<span class="gap" aria-hidden="true">…</span>
			{:else}
				<button
					type="button"
					class={['n num', item === page && 'on']}
					aria-current={item === page ? 'page' : undefined}
					aria-label={`第 ${item} 页`}
					disabled={busy && item !== page}
					onclick={() => item !== page && onchange(item)}
				>{item}</button>
			{/if}
		{/each}
		<Button variant="ghost" size="sm" icon={ChevronRight} label="下一页" disabled={busy || page >= pages} onclick={() => onchange(page + 1)} />
	</div>
</nav>

<style>
	.pager {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: var(--s-2) var(--s-4);
		font-size: var(--fs--1);
	}
	.total {
		color: var(--ink-soft);
	}
	.pages {
		display: flex;
		align-items: center;
		gap: 0.15rem;
		margin-inline-start: auto;
	}
	.n {
		position: relative;
		isolation: isolate;
		min-inline-size: var(--ctl-h-sm);
		block-size: var(--ctl-h-sm);
		padding-inline: 0.4rem;
		border: 0;
		background: none;
		color: var(--ink-soft);
		cursor: pointer;
		transition:
			background-color var(--t-1) var(--ease-rise),
			color var(--t-1) var(--ease-rise);
	}
	.n:hover:not(.on, :disabled) {
		background-color: var(--hover);
		color: var(--ink);
	}
	.n:disabled {
		cursor: progress;
	}
	/* 当前页的方框，翻页时滑到新的那一格。 */
	.on {
		color: var(--ink);
		cursor: default;
	}
	.on::before {
		content: "";
		position: absolute;
		inset: 0;
		z-index: -1;
		border: 1px solid var(--ink);
		background-color: var(--paper-hi);
	}
	.gap {
		inline-size: 1.25rem;
		color: var(--ink-faint);
		text-align: center;
	}
</style>
