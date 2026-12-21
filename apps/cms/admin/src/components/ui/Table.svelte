<script lang="ts">
import type { Snippet } from 'svelte';
import { flow } from './motion.ts';
import Waiting from './Waiting.svelte';

/**
 * 数据表：页面照常写 <tr>、<th>、<td>，样式由这里统一给。表头吸顶，行悬停有底色，
 * 选中的行加 aria-selected="true"。刷新时 busy 让旧数据淡一点、顶上走一道进度线，版面不动。
 * 数字列给 <td class="num">，操作列给 <td class="actions">（靠右、不换行）。
 * 没有数据时不要渲染空表，换成 EmptyState。行会依次升起、换位时滑过去；行上加 out:leave，删掉时才有淡出。
 */
let {
	caption,
	head,
	busy = false,
	/** compact：行高更紧，用于一屏要看很多条的地方。 */
	compact = false,
	children,
}: {
	/** 表格的读屏标题，不显示。 */
	caption: string;
	head: Snippet;
	busy?: boolean | undefined;
	compact?: boolean | undefined;
	children: Snippet;
} = $props();
</script>

<div class={['wrap', busy && 'busy', compact && 'compact']} aria-busy={busy || undefined} data-own-motion>
	{#if busy}<span class="progress"><Waiting size="100%" /></span>{/if}
	<table>
		<caption class="sr-only">{caption}</caption>
		<thead>{@render head()}</thead>
		<tbody {@attach flow}>{@render children()}</tbody>
	</table>
</div>

<style>
	.wrap {
		position: relative;
		overflow-x: auto;
	}
	/* 少了一行，框当场变矮，下面滑上来的行还在框外：滑动期间在底下留出余地，不把它裁掉。 */
	.wrap:has(:global(tbody[data-moving])) {
		margin-block-end: -6rem;
		padding-block-end: 6rem;
	}
	/* 刷新进度：表格上沿的线。很快就回来的刷新不必露面，所以稍等一下才显出来。 */
	.progress {
		position: absolute;
		inset-inline: 0;
		inset-block-start: 0;
		z-index: 2;
		display: grid;
		color: var(--ink-soft);
		animation: ui-appear var(--t-2) var(--ease-rise) var(--t-1) backwards;
	}
	table {
		inline-size: 100%;
		border-collapse: collapse;
		font-size: var(--fs--1);
	}
	thead {
		animation: ui-appear var(--t-3) var(--ease-rise);
	}
	tbody {
		transition: opacity var(--t-2) var(--ease-rise);
	}
	.busy tbody {
		opacity: 0.55;
	}
	thead :global(th) {
		position: sticky;
		inset-block-start: 0;
		z-index: 1;
		padding: 0.75rem 0.875rem;
		border-block-end: 2px solid var(--ink);
		background-color: var(--paper);
		color: var(--ink-soft);
		font-size: var(--fs--2);
		letter-spacing: 0.15em;
		text-align: start;
		white-space: nowrap;
	}
	tbody :global(td),
	tbody :global(th) {
		padding: 0.875rem;
		border-block-end: 1px solid var(--line);
		font-family: inherit;
		font-weight: inherit;
		text-align: start;
		vertical-align: middle;
	}
	.compact tbody :global(:is(td, th)) {
		padding-block: 0.4rem;
	}
	tbody :global(tr) {
		transition: background-color var(--t-1) var(--ease-rise);
	}
	tbody :global(tr:hover) {
		background-color: var(--hover);
	}
	tbody :global(tr[aria-selected="true"]) {
		background-color: var(--red-wash);
	}
	tbody :global(tr:last-child > *) {
		border-block-end: 0;
	}
	table :global(.num) {
		font-variant-numeric: tabular-nums;
		text-align: end;
	}
	table :global(.actions) {
		inline-size: 1%;
		text-align: end;
		white-space: nowrap;
	}
	table :global(.muted) {
		color: var(--ink-soft);
	}
	/* 日期、时间这类不该折行的列。 */
	table :global(.nowrap) {
		white-space: nowrap;
	}
	/* 窄屏放不下并排的列：每行改成首格独占一行，其余几格顺着排。 */
	@media (width < 40rem) {
		table,
		tbody {
			display: block;
		}
		thead {
			position: absolute;
			inline-size: 1px;
			block-size: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
		tbody :global(tr) {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: 0.25rem 0.875rem;
			padding: 0.875rem;
			border-block-end: 1px solid var(--line);
		}
		.compact tbody :global(tr) {
			padding-block: 0.5rem;
		}
		tbody :global(tr:last-child) {
			border-block-end: 0;
		}
		tbody :global(:is(td, th)),
		.compact tbody :global(:is(td, th)) {
			min-inline-size: 0;
			padding: 0;
			border: 0;
		}
		.wrap:not(.compact) tbody :global(tr > :first-child) {
			flex: 1 0 100%;
		}
		table :global(.actions) {
			inline-size: auto;
			margin-inline-start: auto;
		}
	}
</style>
