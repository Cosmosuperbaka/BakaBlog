<script lang="ts">
import type { VisitReport } from '@bakablog/contract';
import Count from '../ui/Count.svelte';
import { amount, compare, duration, earlier, type Part, percent } from './words.ts';

/** 四个大数字，前两个和前一段时间比一句，后两个说明是怎么算的。 */
let { report }: { report: VisitReport } = $props();

const { totals, previous, range } = $derived(report);
const against = (now: number, then: number | undefined, unit: string) =>
	range === 'all' || then === undefined ? '' : compare(now, then, earlier[range], unit);
const figures = $derived<{ name: string; parts: Part[]; note: string }[]>([
	{
		name: '打开',
		parts: [amount(totals.views, '次')],
		note: against(totals.views, previous?.views, '次') || '从开始统计到现在',
	},
	{
		name: '访客',
		parts: [amount(totals.visitors, '人')],
		note: against(totals.visitors, previous?.visitors, '人') || '每天的人数相加',
	},
	{
		name: '停留',
		parts: totals.seconds === null ? [] : duration(totals.seconds),
		note: '每次打开的中位数',
	},
	{
		name: '读到底',
		parts: totals.finished === null ? [] : [{ value: percent(totals.finished), unit: '' }],
		note: '占文章打开次数',
	},
]);
</script>

<dl class="figures">
	{#each figures as { name, parts, note } (name)}
		<div class="figure">
			<dt class="ui-label">{name}</dt>
			<dd class="big">
				{#each parts as { value, unit } (unit)}<span class="latin"><Count {value} /></span>{#if unit}<span class="unit">{unit}</span>{/if}{:else}<span class="latin none">—</span>{/each}
			</dd>
			<dd class="note">{note}</dd>
		</div>
	{/each}
</dl>

<style>
	.figures {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}
	.figure {
		display: grid;
		gap: var(--s-1);
		align-content: start;
		min-inline-size: 0;
		padding-inline: var(--s-5) var(--s-3);
		border-inline-start: var(--rule-soft);
	}
	.figure:first-child {
		padding-inline-start: 0;
		border-inline-start: 0;
	}
	.big {
		display: flex;
		align-items: baseline;
		gap: 0.3rem;
		white-space: nowrap;
	}
	.big .latin {
		font-weight: 300;
		font-size: 3.5rem;
		letter-spacing: -0.02em;
		line-height: 1.15;
	}
	.none {
		color: var(--ink-faint);
	}
	.unit {
		margin-inline-end: 0.15rem;
		font-size: var(--fs--1);
	}
	.note {
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	@media (width < 72rem) {
		.big .latin {
			font-size: 2.75rem;
		}
		.figure {
			padding-inline-start: var(--s-4);
		}
	}
	@media (width < 48rem) {
		.figures {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			row-gap: var(--s-5);
		}
		.figure:nth-child(odd) {
			padding-inline-start: 0;
			border-inline-start: 0;
		}
	}
</style>
