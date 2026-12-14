<script lang="ts">
import type { Snippet } from 'svelte';

/**
 * 数据表：页面照常写 <tr>、<th>、<td>，样式由这里统一给。表头吸顶，行悬停有底色，
 * 选中的行加 aria-selected="true"。刷新时 busy 让旧数据淡一点、顶上走一道进度线，版面不动。
 * 数字列给 <td class="num">，操作列给 <td class="actions">（靠右、不换行）。
 * 没有数据时不要渲染空表，换成 EmptyState。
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

<div class={['wrap', busy && 'busy', compact && 'compact']} aria-busy={busy || undefined}>
	<table>
		<caption class="sr-only">{caption}</caption>
		<thead>{@render head()}</thead>
		<tbody>{@render children()}</tbody>
	</table>
</div>

<style>
	.wrap {
		position: relative;
		overflow-x: auto;
	}
	/* 刷新进度：表头下沿一道群青的线从左走到右。 */
	.busy::before {
		content: "";
		position: absolute;
		inset-inline: 0;
		inset-block-start: 0;
		z-index: 2;
		block-size: 2px;
		background: linear-gradient(90deg, transparent, var(--ultramarine), transparent);
		background-size: 40% 100%;
		background-repeat: no-repeat;
		animation: scan 1.2s var(--ease-in-out) infinite;
	}
	@keyframes scan {
		from {
			background-position: -40% 0;
		}
		to {
			background-position: 140% 0;
		}
	}
	table {
		inline-size: 100%;
		border-collapse: collapse;
		font-size: var(--fs--1);
	}
	.busy tbody {
		opacity: 0.55;
		transition: opacity var(--t-2) var(--ease-out);
	}
	thead :global(th) {
		position: sticky;
		inset-block-start: 0;
		z-index: 1;
		padding: 0.55rem 0.75rem;
		border-block-end: 1px solid var(--line-strong);
		background-color: var(--paper-lo);
		color: var(--ink-soft);
		font-weight: inherit;
		font-size: var(--fs--2);
		letter-spacing: 0.12em;
		text-align: start;
		white-space: nowrap;
	}
	tbody :global(td),
	tbody :global(th) {
		padding: 0.7rem 0.75rem;
		border-block-end: 1px solid var(--line);
		font-weight: inherit;
		text-align: start;
		vertical-align: middle;
	}
	.compact tbody :global(:is(td, th)) {
		padding-block: 0.4rem;
	}
	table :global(:is(td, th):first-child) {
		padding-inline-start: var(--s-5);
	}
	table :global(:is(td, th):last-child) {
		padding-inline-end: var(--s-5);
	}
	tbody :global(tr) {
		transition: background-color var(--t-1) var(--ease-out);
	}
	tbody :global(tr:hover) {
		background-color: color-mix(in oklab, var(--paper-lo) 70%, transparent);
	}
	tbody :global(tr[aria-selected="true"]) {
		background-color: var(--tint-selected);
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
	@media (prefers-reduced-motion: reduce) {
		.busy::before {
			animation: none;
			background-size: 100% 100%;
		}
	}
</style>
