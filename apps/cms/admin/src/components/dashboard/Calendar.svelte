<script lang="ts">
import type { StatsResponse } from '@bakablog/contract';

/**
 * 写作日历：最近一年每天发了几篇，一格一天、一列一周，颜色越深写得越多。
 * 日期按服务端给的站点时区分日；格子排到今天所在的那一周为止。
 */
let { days, now = new Date() }: { days: StatsResponse['days']; now?: Date } = $props();

const key = (date: Date) =>
	`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const cells = $derived.by(() => {
	const counts = new Map(days.map((day) => [day.date, day]));
	const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
	// 从 52 周前的那个星期日开始，最后一列是本周。
	const start = new Date(end);
	start.setDate(end.getDate() - end.getDay() - 52 * 7);
	const list: { date: string; posts: number; notes: number; future: boolean }[] = [];
	for (const day = new Date(start); list.length < 53 * 7; day.setDate(day.getDate() + 1)) {
		const found = counts.get(key(day));
		list.push({
			date: key(day),
			posts: found?.posts ?? 0,
			notes: found?.notes ?? 0,
			future: day > end,
		});
	}
	return list;
});
const totals = $derived(
	days.reduce((sum, day) => ({ posts: sum.posts + day.posts, notes: sum.notes + day.notes }), {
		posts: 0,
		notes: 0,
	}),
);
const level = (count: number) =>
	count === 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : count <= 6 ? 3 : 4;
const label = (cell: (typeof cells)[number]) => {
	const [, month, date] = cell.date.split('-').map(Number);
	return `${month}月${date}日：文章 ${cell.posts}，短记 ${cell.notes}`;
};
</script>

<figure class="calendar">
	<div class="grid" role="img" aria-label={`最近一年发表了 ${totals.posts} 篇文章、${totals.notes} 条短记`}>
		{#each cells as cell (cell.date)}
			<span
				class={['cell', `l${level(cell.posts + cell.notes)}`, cell.future && 'future']}
				title={cell.future ? undefined : label(cell)}
			></span>
		{/each}
	</div>
	<figcaption>
		<span>最近一年发表了 <span class="num">{totals.posts}</span> 篇文章、<span class="num">{totals.notes}</span> 条短记</span>
		<span class="legend" aria-hidden="true">少<i class="cell l0"></i><i class="cell l1"></i><i class="cell l2"></i><i class="cell l3"></i><i class="cell l4"></i>多</span>
	</figcaption>
</figure>

<style>
	.calendar {
		display: grid;
		gap: var(--s-3);
		margin: 0;
	}
	.grid {
		display: grid;
		grid-template-rows: repeat(7, auto);
		grid-auto-flow: column;
		grid-auto-columns: minmax(0, 1fr);
		gap: 3px;
	}
	.cell {
		display: block;
		aspect-ratio: 1;
		min-inline-size: 0.5rem;
		border-radius: 2px;
		background-color: color-mix(in oklab, var(--ink) 7%, transparent);
	}
	.l1 {
		background-color: color-mix(in oklab, var(--malachite) 35%, transparent);
	}
	.l2 {
		background-color: color-mix(in oklab, var(--malachite) 58%, transparent);
	}
	.l3 {
		background-color: color-mix(in oklab, var(--malachite) 80%, transparent);
	}
	.l4 {
		background-color: var(--malachite);
	}
	.future {
		visibility: hidden;
	}
	figcaption {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: var(--s-2) var(--s-4);
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	.legend {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		font-size: var(--fs--2);
	}
	.legend .cell {
		inline-size: 0.7rem;
		min-inline-size: 0;
	}
	.legend .cell:first-of-type {
		margin-inline-start: 0.3rem;
	}
	.legend .cell:last-of-type {
		margin-inline-end: 0.3rem;
	}
</style>
