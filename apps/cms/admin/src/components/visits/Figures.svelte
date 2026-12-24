<script lang="ts">
import type { VisitReport } from '@bakablog/contract';
import Count from '../ui/Count.svelte';
import { amount, compare, duration, earlier, type Part, percent } from './words.ts';

/** 四个大数字，前两个和前一段时间比一句，各自写明怎么算的。 */
let { report }: { report: VisitReport } = $props();

const { totals, previous, range } = $derived(report);
/** 和前一段比的那半句；没得比时是空的。 */
const against = (now: number, then: number | undefined, unit: string) =>
	range === 'all' || then === undefined ? [] : [compare(now, then, earlier[range], unit)];
const views = $derived(against(totals.views, previous?.views, '次'));
const people = $derived(against(totals.visitors, previous?.visitors, '人'));
/** 说明按半句分开放，窄了从逗号后面换行，不从词中间断。 */
const figures = $derived<{ name: string; parts: Part[]; note: string[] }[]>([
	{
		name: '打开',
		parts: [amount(totals.views, '次')],
		note: views.length
			? views
			: range === 'all'
				? ['从开始统计到现在']
				: ['开始统计还不久', '暂时没得比'],
	},
	{
		name: '访客',
		parts: [amount(totals.visitors, '人')],
		// 只看一天时没有「隔天」。
		note:
			range !== 'today'
				? [...people, '隔天再来另算一位']
				: people.length
					? people
					: ['同一个人只算一位'],
	},
	{
		name: '停留',
		parts: totals.seconds === null ? [] : duration(totals.seconds),
		note: ['中位数', '一眼就走的不算'],
	},
	{
		name: '读到底',
		parts: totals.finished === null ? [] : [{ value: percent(totals.finished), unit: '' }],
		note: ['占文章打开次数'],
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
			<dd class="note">{#each note as half, i (half)}<span>{half}{i < note.length - 1 ? '，' : ''}</span>{/each}</dd>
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
	.note span {
		display: inline-block;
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
