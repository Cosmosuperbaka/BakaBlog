<script lang="ts">
import type { VisitReport } from '@bakablog/contract';
import Remark from './Remark.svelte';
import { dates, height, labels, moment, number, posted, tick, ticks } from './words.ts';

/**
 * 走势：每一格两根套着的柱，外面是打开几次，里面是几位访客，共用一根纵轴；发了文章的那一格底线上有个小圈。
 * 指着、点到、用方向键移到哪一格，哪一格变朱红，上面那行读出它的数；都没有时读最多的那一格。
 * 键盘上整张图是一个滑块，一格一格地走；读屏另有一张同样数据的表。
 */
let { report }: { report: VisitReport } = $props();

const series = $derived(report.series);
const last = $derived(series.length - 1);
const top = $derived(Math.max(...series.map(({ views }) => views)));
const names = $derived(labels(report.range, series));
const issued = $derived(series.some(({ posts }) => posts.length));
/** 按月看时差不多每一格都发过文章，画了圈也看不出什么。 */
const ringed = $derived(report.range !== 'year' && report.range !== 'all');
/** 一样多的取最近的那个。 */
const peak = $derived(
	series.reduce((best, { views }, i) => (views >= (series[best]?.views ?? 0) ? i : best), 0),
);

/** 鼠标正指着的，和点过、用键盘走到的。鼠标移开后回到后者，焦点离开才放下。 */
let pointed = $state<number | null>(null);
let kept = $state<number | null>(null);
const active = $derived(pointed ?? kept);
const shown = $derived(series[active ?? peak]);
const spoken = $derived(series[kept ?? last]);
const sentence = (cell: (typeof series)[number] | undefined) =>
	cell &&
	[
		moment(cell.at),
		`打开 ${number(cell.views)} 次`,
		`访客 ${number(cell.visitors)} 人`,
		posted(cell.posts),
	]
		.filter(Boolean)
		.join('，');
/** 没指着哪一格时，说明小圈是什么。 */
const legend = $derived(
	active === null && ringed ? `是发文的${report.range === 'today' ? '钟点' : '日子'}` : '',
);

let plot: HTMLElement;
/** 按横向位置认是哪一格，不必正好落在柱子上。今天还没到的钟点不算。 */
function at(event: PointerEvent) {
	const { left, width } = plot.getBoundingClientRect();
	const index = Math.floor(((event.clientX - left) / width) * names.length);
	return index >= 0 && index <= last ? index : null;
}
function move(event: PointerEvent) {
	// 手指按着左右滑也能逐格看；它没有悬停，抬起后留在最后一格。
	if (event.pointerType === 'touch') kept = at(event) ?? kept;
	else pointed = at(event);
}
function key(event: KeyboardEvent) {
	const from = kept ?? last;
	const to = {
		ArrowLeft: from - 1,
		ArrowDown: from - 1,
		ArrowRight: from + 1,
		ArrowUp: from + 1,
		Home: 0,
		End: last,
	}[event.key];
	if (to === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
	event.preventDefault();
	pointed = null;
	kept = Math.min(Math.max(to, 0), last);
}
</script>

<div class={['trend', active !== null && 'reading']}>
	<div class="read" aria-hidden="true">
		<p class="when">{#if active === null}<span class="most">最多的是</span>{/if}{shown && moment(shown.at)}</p>
		<p class="key views">打开 <span class="latin num">{number(shown?.views ?? 0)}</span> 次</p>
		<p class="key visitors">访客 <span class="latin num">{number(shown?.visitors ?? 0)}</span> 人</p>
		{#if issued}<p class={['posts', ringed && 'ringed']}>{posted(shown?.posts ?? []) || legend}</p>{/if}
	</div>
	<div class="chart">
		<div class="marks" aria-hidden="true">
			{#each ticks(top) as mark (mark)}<span class="mark latin" style:inset-block-end={`${(mark / top) * 100}%`}>{tick(mark, top)}</span>{/each}
		</div>
		<div
			class="plot"
			bind:this={plot}
			style:--count={names.length}
			role="slider"
			tabindex="0"
			aria-label="走势，左右键逐格看"
			aria-valuemin={0}
			aria-valuemax={last}
			aria-valuenow={kept ?? last}
			aria-valuetext={sentence(spoken)}
			onkeydown={key}
			onfocus={() => (kept ??= last)}
			onblur={() => (kept = null)}
			onpointerdown={(event) => (kept = at(event) ?? kept)}
			onpointermove={move}
			onpointerleave={() => (pointed = null)}
			onpointercancel={() => (kept = null)}
		>
			{#each names as name, index (index)}
				{@const cell = series[index]}
				<div class={['cell', index === active && 'on']} style:--nth={index / names.length}>
					{#if cell}
						<span class="bar views" style:scale={`1 ${height(cell.views, top)}`}></span>
						<span class="bar visitors" style:scale={`1 ${height(cell.visitors, top)}`}></span>
						{#if ringed && cell.posts.length}<span class="ring"></span>{/if}
					{/if}
					{#if name}<span class={['name latin', name.minor && 'minor']}>{name.text}{#if name.under}<span class={['under', name.again && 'again']}>{name.under}</span>{/if}</span>{/if}
				</div>
			{/each}
		</div>
	</div>
	{#if report.full.length}<Remark>{dates(report.full)}记满了，后来的没有记。</Remark>{/if}
	<div class="sr-only">
		<table>
			<caption>走势</caption>
			<thead><tr><th scope="col">时间</th><th scope="col">打开次数</th><th scope="col">访客人数</th>{#if issued}<th scope="col">文章</th>{/if}</tr></thead>
			<tbody>
				{#each series as { at, views, visitors, posts } (at)}
					<tr><th scope="row">{moment(at)}</th><td>{views}</td><td>{visitors}</td>{#if issued}<td>{posted(posts)}</td>{/if}</tr>
				{/each}
			</tbody>
		</table>
	</div>
</div>

<style>
	.trend {
		--outer: color-mix(in oklab, var(--ink-soft) 50%, var(--paper));
		--inner: var(--ink);
		/* 纵轴的数字写在右边，左沿和页面上别的字对齐。 */
		--axis: 2.75rem;
		container-type: inline-size;
	}
	.read {
		display: flex;
		align-items: baseline;
		gap: var(--s-1) var(--s-5);
		margin-block-end: var(--s-5);
	}
	.when {
		min-inline-size: 13rem;
		font-family: var(--f-bold);
		font-weight: 700;
		font-size: var(--fs-1);
	}
	.reading .when {
		color: var(--red);
	}
	.most {
		margin-inline-end: 0.5em;
		color: var(--ink-soft);
		font-family: var(--f-serif);
		font-weight: 400;
		font-size: var(--fs--1);
	}
	.key {
		display: flex;
		align-items: baseline;
		gap: 0.3em;
		min-inline-size: 8.5rem;
		color: var(--ink-soft);
		font-size: var(--fs--1);
		white-space: nowrap;
	}
	.key .num {
		color: var(--ink);
		font-size: var(--fs-1);
	}
	/* 图例就是两根小柱，颜色跟着图里变。 */
	.key::before {
		content: "";
		align-self: center;
		inline-size: 0.75rem;
		block-size: 0.75rem;
		margin-inline-end: 0.2em;
		background-color: var(--outer);
		transition: background-color var(--t-1) var(--ease-rise);
	}
	.key.visitors::before {
		inline-size: 0.375rem;
		background-color: var(--inner);
	}
	/* 题目有长有短，一行放不下的省略掉，指到哪一格图都不会跟着上下跳。 */
	.posts {
		flex: 1;
		min-inline-size: 0;
		min-block-size: 1lh;
		overflow: hidden;
		color: var(--ink-soft);
		font-size: var(--fs--1);
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.ring,
	.ringed:not(:empty)::before {
		inline-size: 0.5rem;
		block-size: 0.5rem;
		border: 1.5px solid var(--inner);
		border-radius: 50%;
		background-color: var(--paper);
	}
	.ringed:not(:empty)::before {
		content: "";
		display: inline-block;
		margin-inline-end: 0.45em;
	}
	.reading :is(.key, .posts),
	.on {
		--outer: color-mix(in oklab, var(--red) 50%, var(--paper));
		--inner: var(--red);
	}
	.chart {
		position: relative;
		block-size: 15rem;
		margin-block-end: 3rem;
		border-block-end: var(--rule);
	}
	.marks {
		position: absolute;
		inset: 0;
	}
	.mark {
		position: absolute;
		inset-inline: 0;
		padding-block-start: 0.2rem;
		translate: 0 100%;
		border-block-start: var(--rule-soft);
		color: var(--ink-soft);
		font-size: var(--fs--2);
		line-height: 1;
		text-align: end;
	}
	.plot {
		position: relative;
		display: grid;
		grid-template-columns: repeat(var(--count), minmax(0, 1fr));
		/* 刚开始统计时只有一两个月，靠左排，不把一根柱子撑满整幅。 */
		max-inline-size: calc(var(--count) * 10rem);
		block-size: 100%;
		margin-inline-end: var(--axis);
		touch-action: pan-y;
		cursor: crosshair;
	}
	.plot:focus-visible {
		outline-offset: 6px;
	}
	.cell {
		position: relative;
		display: grid;
		justify-items: center;
	}
	.bar {
		grid-area: 1 / 1;
		inline-size: min(64%, 2.25rem);
		block-size: 100%;
		background-color: var(--outer);
		transform-origin: 50% 100%;
		/* 从底线往上画，左边的先起笔。 */
		--draw: 1 0;
		animation: ui-draw var(--t-rise) var(--ease-rise) calc(var(--nth) * var(--t-3)) backwards;
		transition:
			scale var(--t-3) var(--ease-rise),
			background-color var(--t-1) var(--ease-rise);
	}
	.bar.visitors {
		inline-size: min(32%, 1.125rem);
		background-color: var(--inner);
	}
	/* 圈心落在底线上。 */
	.ring {
		z-index: 1;
		grid-area: 1 / 1;
		align-self: end;
		translate: 0 calc(50% + 0.5px);
	}
	/* 没人来的一格也要看得出指着的是它。 */
	.on::after {
		content: "";
		position: absolute;
		inset-block-end: -2px;
		inset-inline: 0;
		block-size: 3px;
		background-color: var(--red);
	}
	.name {
		position: absolute;
		inset-block-start: calc(100% + 0.5rem);
		inset-inline-start: 50%;
		translate: -50% 0;
		color: var(--ink-soft);
		font-size: var(--fs--2);
		line-height: 1.4;
		text-align: center;
		white-space: nowrap;
	}
	.under {
		display: block;
	}
	.again {
		display: none;
	}
	.on .name {
		color: var(--red);
	}
	/* 系统的强制配色会把底色一概抹掉，柱子和图例要自己留住。 */
	@media (forced-colors: active) {
		.trend {
			--outer: GrayText;
			--inner: CanvasText;
			--paper: Canvas;
		}
		.reading :is(.key, .posts),
		.on {
			--outer: GrayText;
			--inner: Highlight;
		}
		.bar,
		.ring,
		.key::before,
		.posts::before,
		.on::after {
			forced-color-adjust: none;
		}
		.on::after {
			background-color: Highlight;
		}
	}
	@container (width < 40rem) {
		.read {
			flex-wrap: wrap;
		}
		.posts {
			flex: 1 0 100%;
		}
		.minor {
			display: none;
		}
		.again {
			display: block;
		}
		/* 格子一多就比年份窄，开头那个会伸到页边外面去，往里让一点。 */
		.cell:first-child .name:has(.under) {
			inset-inline-start: max(50%, 0.6rem);
		}
		/* 年份比月份长，和月份左边对齐，多出来的往右伸。 */
		.cell:first-child .under {
			inline-size: 0;
		}
		.when {
			flex: 1 0 100%;
		}
		.chart {
			block-size: 11rem;
		}
	}
</style>
