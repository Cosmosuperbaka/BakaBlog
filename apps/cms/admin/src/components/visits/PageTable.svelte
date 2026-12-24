<script lang="ts">
import type { VisitReport } from '@bakablog/contract';
import ChevronDown from '@lucide/svelte/icons/chevron-down';
import { SvelteSet } from 'svelte/reactivity';
import { editPath } from '../../lib/admin.svelte.ts';
import { leave } from '../ui/motion.ts';
import Table from '../ui/Table.svelte';
import Folded from './Folded.svelte';
import Remark from './Remark.svelte';
import Share from './Share.svelte';
import { duration, number, percent, say } from './words.ts';

/**
 * 各篇文章与各个页面，按打开次数从多到少。底线上的墨线是它占全部打开次数的几成。
 * 来源一栏写站外最多的那个，点开在下面多出几行，是这一篇的读者各从哪来。
 */
let { pages, totals }: { pages: VisitReport['pages']; totals: VisitReport['totals'] } = $props();

type Item = VisitReport['pages'][number];
// 改了题名、撤回再发都还是那一篇；没有编号的只有固定的几页与已删除的文章，各只有一项。
const key = ({ postId, page }: Item) => postId ?? page;
const opened = new SvelteSet<string>();
const toggle = (name: string) => void (opened.delete(name) || opened.add(name));

const sum = (items: { views: number }[]) => items.reduce((n, { views }) => n + views, 0);
/** 列出来的来源只有最多的几个，余下的合成一项，连同站内点开的，加起来正好是打开次数。 */
const sourcesOf = ({ sources, inside, views }: Item) =>
	[
		...sources,
		{ name: '其他来源', views: views - inside - sum(sources) },
		{ name: '站内点开', views: inside },
	].filter(({ views }) => views);
const foot = $derived(
	[
		sum(pages) < totals.views - totals.missing && `只列了最多的 ${pages.length} 项。`,
		totals.missing && `另有 ${number(totals.missing)} 次打开的是找不到的地址，列在下面。`,
	]
		.filter(Boolean)
		.join(''),
);
</script>

{#snippet cell(name: string, value: string | null)}
	<td class={['num latin', value === null && 'none']}><span class="cap">{name}</span>{value ?? '—'}</td>
{/snippet}

<section>
<h2>文章与页面</h2>
<Folded items={pages} few={10} unit="项">
	{#snippet children(shown)}
		<Table caption="文章与页面">
			{#snippet head()}
				<tr>
					<th scope="col"><span class="sr-only">题名</span></th>
					<th scope="col" class="num">打开</th>
					<th scope="col" class="num">访客</th>
					<th scope="col" class="num">停留</th>
					<th scope="col" class="num">读到底</th>
					<th scope="col" class="num">来源</th>
				</tr>
			{/snippet}
			{#each shown as item (key(item))}
				{@const { page, title, postId, views, visitors, seconds, finished } = item}
				{@const sources = sourcesOf(item)}
				{@const first = sources[0]}
				{@const open = opened.has(key(item))}
				<tr data-row tabindex="-1" out:leave>
					<td class="title">
						{#if postId}<a href={editPath(postId)}>{title || '（无标题）'}</a>{:else}<span class={page === 'post' ? 'gone' : undefined}>{title}</span>{/if}
						<Share of={views / totals.views} />
					</td>
					{@render cell('打开', number(views))}
					{@render cell('访客', number(visitors))}
					{@render cell('停留', seconds === null ? null : say(duration(seconds)))}
					{@render cell('读到底', finished === null ? null : percent(finished))}
					<td class="num from">
						<span class="cap">来源</span>
						{#if sources.length > 1}
							<button type="button" aria-expanded={open} onclick={() => toggle(key(item))}>
								<span class="name">{first?.name}</span>
								<span class="latin">{percent((first?.views ?? 0) / views)}</span>
								<ChevronDown size={13} strokeWidth={1.7} aria-hidden="true" />
							</button>
						{:else}<span class="only">{first?.name}</span>{/if}
					</td>
				</tr>
				{#each open ? sources : [] as source (source.name)}
					<tr class="source" out:leave>
						<td>{source.name}</td>
						<td class="num latin">{number(source.views)}<span class="sr-only"> 次</span></td>
						<td colspan="4" class="num latin">{percent(source.views / views)}</td>
					</tr>
				{/each}
			{/each}
		</Table>
	{/snippet}
</Folded>
{#if foot}<Remark>{foot}</Remark>{/if}
</section>

<style>
	/* 题目坐在表头那一行里，和下面几份名单的写法一致。表头里不能放标题，所以叠上去。 */
	section {
		position: relative;
	}
	h2 {
		position: absolute;
		inset-block-start: 0.4rem;
		z-index: 2;
		font-size: var(--fs-2);
		line-height: 1.8rem;
	}
	tr {
		position: relative;
		outline-offset: -2px;
	}
	.title {
		inline-size: 100%;
		overflow-wrap: anywhere;
		text-wrap: pretty;
	}
	a {
		font-family: var(--f-bold);
		font-weight: 700;
		font-size: var(--fs-0);
		text-decoration: none;
	}
	.gone,
	.none {
		color: var(--ink-soft);
	}
	.num {
		white-space: nowrap;
	}
	.from {
		color: var(--ink-soft);
	}
	button {
		display: inline-flex;
		align-items: baseline;
		gap: 0.35em;
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
		transition: color var(--t-1) var(--ease-rise);
	}
	button:hover {
		color: var(--red);
	}
	button :global(svg) {
		align-self: center;
	}
	button[aria-expanded="true"] :global(svg) {
		scale: 1 -1;
	}
	/* 域名有长有短，太长的在这一栏里省略，展开后写全。 */
	.name,
	.only {
		display: inline-block;
		max-inline-size: 9rem;
		overflow: hidden;
		text-overflow: ellipsis;
		vertical-align: bottom;
	}
	/* 这几行是上面那一行的细目：小一号，往里缩，不画自己的线。 */
	.source td {
		padding-block: 0.3rem;
		border-block-end: 0;
		color: var(--ink-soft);
		font-size: var(--fs--2);
	}
	.source td:first-child {
		padding-inline-start: var(--s-5);
		word-break: break-all;
	}
	/* 与上面那栏的百分数对齐，让开后面的箭头。 */
	.source td:last-child {
		padding-inline-end: calc(0.875rem + 13px + 0.35em);
	}
	tr:not(.source) + .source td {
		padding-block-start: 0.6rem;
	}
	/* 下面还有「还有几项」，最后一行的底线也要在。窄屏上一行里的格子是散开的，线归整行画。 */
	@media (width >= 40rem) {
		tr:last-child > td {
			border-block-end: var(--rule-soft);
		}
		.source:has(+ tr:not(.source)) td,
		.source:last-child td {
			padding-block-end: 0.7rem;
			border-block-end: var(--rule-soft);
		}
	}
	/* 表格的滚动框会裁掉伸到框外的线。 */
	tr:last-child :global(.share) {
		inset-block-end: 0;
	}
	.cap {
		display: none;
	}
	@media (width < 40rem) {
		h2 {
			position: static;
			padding-block-end: var(--s-2);
			border-block-end: 2px solid var(--ink);
		}
		tr {
			column-gap: 0.6rem;
		}
		tr[data-row]:last-child {
			border-block-end: var(--rule-soft);
		}
		.cap {
			display: inline;
			margin-inline-end: 0.35em;
			color: var(--ink-soft);
		}
		.num {
			font-size: var(--fs--2);
		}
		.num.none {
			display: none;
		}
		.source {
			justify-content: space-between;
			padding: 0.3rem 0.875rem 0.3rem var(--s-5);
			border-block-end: 0;
		}
		.source td:first-child {
			max-inline-size: calc(100% - 7rem);
			padding-inline-start: 0;
		}
		.source td:last-child {
			inline-size: 3rem;
			padding-inline-end: 0;
		}
		.source:has(+ tr:not(.source)),
		.source:last-child {
			padding-block-end: 0.7rem;
			border-block-end: var(--rule-soft);
		}
	}
</style>
