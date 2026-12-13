<script lang="ts">
import type { Activity } from '@bakablog/contract';
import RefreshCw from '@lucide/svelte/icons/refresh-cw';
import Search from '@lucide/svelte/icons/search';
import { onMount } from 'svelte';
import { actionLabel, actionTone } from '../components/activity.ts';
import Pager from '../components/Pager.svelte';
import {
	type ActivityGroup,
	activityGroup,
	activityGroups,
} from '../components/system/activity-groups.ts';
import { fullTime, when } from '../components/time.ts';
import Button from '../components/ui/Button.svelte';
import EmptyState from '../components/ui/EmptyState.svelte';
import Input from '../components/ui/Input.svelte';
import Panel from '../components/ui/Panel.svelte';
import Segmented from '../components/ui/Segmented.svelte';
import Skeleton from '../components/ui/Skeleton.svelte';
import Table from '../components/ui/Table.svelte';
import { api } from '../lib/app.ts';
import { PagedList } from '../lib/state.svelte.ts';

// 每页多放一些：接口没有按类型或对象筛选，筛选只能作用于已载入的这一页。
const list = new PagedList(api.activityList, 50);
let group = $state<ActivityGroup>('all');
let query = $state('');

const rows = $derived.by(() => {
	const needle = query.trim().toLowerCase();
	return list.items.filter(
		(item: Activity) =>
			(group === 'all' || activityGroup(item.action) === group) &&
			(!needle ||
				`${item.subject} ${item.actor} ${actionLabel[item.action]}`.toLowerCase().includes(needle)),
	);
});
const filtering = $derived(group !== 'all' || query.trim() !== '');

onMount(() => {
	void list.load();
});
</script>

<div class="page">
	<Panel flush>
		<div class="tools">
			<Segmented label="按类型筛选" size="sm" bind:value={group} options={activityGroups} />
			<div class="search">
				<Input size="sm" icon={Search} type="search" name="q" placeholder="找对象或操作者" aria-label="找对象或操作者" bind:value={query} />
			</div>
			<Button variant="ghost" size="sm" icon={RefreshCw} busy={list.busy} onclick={() => list.load()}>刷新</Button>
		</div>
		{#if filtering}
			<p class="scope">只在本页的 {list.items.length} 条里筛选，共 {rows.length} 条符合；更早的记录请翻页。</p>
		{/if}

		{#if rows.length}
			<Table caption="操作记录" compact busy={list.busy}>
				{#snippet head()}
					<tr><th>时间</th><th>操作者</th><th>做了什么</th><th>对象</th></tr>
				{/snippet}
				{#each rows as item (item.id)}
					<tr>
						<td class="nowrap muted"><time datetime={item.createdAt} title={fullTime(item.createdAt)}>{when(item.createdAt)}</time></td>
						<td class="nowrap">{item.actor}</td>
						<td class={['act', actionTone(item.action)]}>{actionLabel[item.action]}</td>
						<td class="subject">{#if item.subject}「{item.subject}」{:else}<span class="none">—</span>{/if}</td>
					</tr>
				{/each}
			</Table>
		{:else if list.items.length}
			<EmptyState compact title="本页没有符合的记录" description="换个类型或关键词，或者翻到别的页看看。" />
		{:else if list.busy || !list.error}
			{#if list.busy}<div class="loading"><Skeleton rows={6} /></div>{:else}
				<EmptyState title="还没有操作记录" description="写作、审核、设置的每一次改动都会记在这里，Agent 经令牌做的事也一样。" />
			{/if}
		{/if}
	</Panel>
	<Pager {list} />
</div>

<style>
	.page {
		display: grid;
		gap: var(--s-4);
		max-inline-size: 64rem;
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
		min-inline-size: 12rem;
		max-inline-size: 18rem;
		margin-inline-start: auto;
	}
	.scope {
		margin: 0;
		padding: var(--s-2) var(--s-4);
		color: var(--ink-soft);
		font-size: var(--fs--1);
		background-color: var(--paper-lo);
	}
	.loading {
		padding: var(--s-4) var(--s-5);
	}
	.act.danger {
		color: var(--cinnabar);
	}
	.act.ok {
		color: var(--malachite);
	}
	.subject {
		overflow-wrap: anywhere;
	}
	.none {
		color: var(--ink-faint);
	}
</style>
