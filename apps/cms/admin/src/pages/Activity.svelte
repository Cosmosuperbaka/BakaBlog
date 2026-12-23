<script lang="ts">
import { activityListQuerySchema } from '@bakablog/contract';
import RefreshCw from '@lucide/svelte/icons/refresh-cw';
import { onMount } from 'svelte';
import { actionLabel, actionTone, subjectLink } from '../components/activity.ts';
import Feedback from '../components/Feedback.svelte';
import Pager from '../components/Pager.svelte';
import SearchBox from '../components/SearchBox.svelte';
import { activityGroups } from '../components/system/activity-groups.ts';
import { fullTime, when } from '../components/time.ts';
import Button from '../components/ui/Button.svelte';
import EmptyState from '../components/ui/EmptyState.svelte';
import Panel from '../components/ui/Panel.svelte';
import Segmented from '../components/ui/Segmented.svelte';
import Skeleton from '../components/ui/Skeleton.svelte';
import Table from '../components/ui/Table.svelte';
import { admin, api } from '../lib/app.ts';
import { listAddress } from '../lib/list-address.svelte.ts';
import { activityLog } from '../lib/operations.svelte.ts';

const list = activityLog(api);
const start = listAddress(admin, list, activityListQuerySchema, {
	group: undefined,
	q: undefined,
});
let top = $state<HTMLElement>();
onMount(() => {
	void list.open(start);
});
</script>

<div class="page enter">
	<Panel flush>
		<div class="tools">
			<Segmented label="按类型筛选" size="sm" options={activityGroups} bind:value={list.filters.group} onchange={() => list.apply()} />
			<div class="search"><SearchBox {list} label="搜索操作记录" placeholder="找对象或操作者" /></div>
			<Button variant="ghost" size="sm" icon={RefreshCw} busy={list.busy} onclick={() => list.load()}>刷新</Button>
		</div>
		<div class="list" bind:this={top} tabindex="-1" role="group" aria-label={`第 ${list.page} 页`}>
			<div class="feedback"><Feedback task={list} quiet retry={() => list.retry()} /></div>
			{#if list.items.length}
				<Table caption="操作记录" compact busy={list.busy}>
					{#snippet head()}
						<tr><th>时间</th><th>操作者</th><th>做了什么</th><th>对象</th></tr>
					{/snippet}
					{#each list.items as item (item.id)}
						{@const link = subjectLink(item)}
						<tr>
							<td class="nowrap muted"><time datetime={item.createdAt} title={fullTime(item.createdAt)}>{when(item.createdAt)}</time></td>
							<td class="nowrap">{item.actor}</td>
							<td class={['nowrap act', actionTone(item.action)]}>{actionLabel[item.action]}</td>
							<td class="subject">{#if link}<a href={link}>{item.subject || '（无标题）'}</a>{:else if item.subject}{item.subject}{:else}<span class="none">—</span>{/if}</td>
						</tr>
					{/each}
				</Table>
			{:else if !list.applied || list.busy}
				<div class="loading"><Skeleton rows={6} /></div>
			{:else if !list.error}
				{#if list.applied.group || list.applied.q}
					<EmptyState compact title="没有符合的记录" description="换个类型或关键词看看。" />
				{:else}
					<EmptyState title="还没有操作记录" description="写作、审核、设置的每一次改动都会记在这里，Agent 经令牌做的事也一样。" />
				{/if}
			{/if}
		</div>
	</Panel>
	<Pager {list} {top} />
</div>

<style>
	.page {
		display: grid;
		gap: var(--s-4);
	}
	.tools {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--s-3);
		padding: var(--s-3) var(--s-4);
		border-block-end: 1px solid var(--line);
	}
	.search {
		flex: 1;
		min-inline-size: 10rem;
		max-inline-size: 18rem;
		margin-inline-start: auto;
	}
	.list {
		outline: none;
	}
	.feedback:not(:empty) {
		padding: var(--s-3) var(--s-4) 0;
	}
	.loading {
		padding: var(--s-4) var(--s-5);
	}
	.act.danger {
		color: var(--red);
	}
	.act.ok {
		color: var(--green);
	}
	.subject {
		inline-size: 100%;
		overflow-wrap: anywhere;
	}
	.none {
		color: var(--ink-soft);
	}
	/* 窄屏上对象另起一行，没有对象的就不占这一行。 */
	@media (width < 40rem) {
		.subject:has(.none) {
			display: none;
		}
	}
</style>
