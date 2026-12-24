<script lang="ts">
import type { VisitReport } from '@bakablog/contract';
import { editPath } from '../../lib/admin.svelte.ts';
import { leave } from '../ui/motion.ts';
import Table from '../ui/Table.svelte';
import Folded from './Folded.svelte';
import Share from './Share.svelte';
import { duration, number, percent, say } from './words.ts';

/** 各篇文章与各个页面，按打开次数从多到少。底线上的墨线是它占全部打开次数的几成。 */
let { pages, total }: { pages: VisitReport['pages']; total: number } = $props();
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
				</tr>
			{/snippet}
			<!-- 改了题名、撤回再发都还是那一篇；没有编号的只有固定的几页与已删除的文章，各只有一项。 -->
			{#each shown as { page, title, postId, views, visitors, seconds, finished } (postId ?? page)}
				<tr data-row tabindex="-1" out:leave>
					<td class="title">
						{#if postId}<a href={editPath(postId)}>{title || '（无标题）'}</a>{:else}<span class={page === 'post' ? 'gone' : undefined}>{title}</span>{/if}
						<Share of={views / total} />
					</td>
					{@render cell('打开', number(views))}
					{@render cell('访客', number(visitors))}
					{@render cell('停留', seconds === null ? null : say(duration(seconds)))}
					{@render cell('读到底', finished === null ? null : percent(finished))}
				</tr>
			{/each}
		</Table>
	{/snippet}
</Folded>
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
	/* 下面还有「还有几项」，最后一行的底线也要在。窄屏上一行里的格子是散开的，线归整行画。 */
	@media (width >= 40rem) {
		tr:last-child > td {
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
	}
</style>
