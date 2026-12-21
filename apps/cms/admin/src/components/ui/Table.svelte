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
	/* 刷新进度：表头下沿一道淡墨的线从左走到右。 */
	.busy::before {
		content: "";
		position: absolute;
		inset-inline: 0;
		inset-block-start: 0;
		z-index: 2;
		block-size: 2px;
		background: linear-gradient(90deg, transparent, var(--ink-soft), transparent);
		background-size: 40% 100%;
		background-repeat: no-repeat;
		animation: scan 1.2s var(--ease-rise) infinite;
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
		transition: opacity var(--t-2) var(--ease-rise);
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
	@media (prefers-reduced-motion: reduce) {
		.busy::before {
			animation: none;
			background-size: 100% 100%;
		}
	}
</style>
