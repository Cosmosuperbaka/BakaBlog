<script lang="ts">
import { type ActivityGroup, activityQueryMaxLength } from '@bakablog/contract';
import RefreshCw from '@lucide/svelte/icons/refresh-cw';
import Search from '@lucide/svelte/icons/search';
import { untrack } from 'svelte';
import { actionLabel, actionTone } from '../components/activity.ts';
import Feedback from '../components/Feedback.svelte';
import Pager from '../components/Pager.svelte';
import { activityGroups } from '../components/system/activity-groups.ts';
import { fullTime, when } from '../components/time.ts';
import Button from '../components/ui/Button.svelte';
import EmptyState from '../components/ui/EmptyState.svelte';
import Input from '../components/ui/Input.svelte';
import Panel from '../components/ui/Panel.svelte';
import Segmented from '../components/ui/Segmented.svelte';
import Skeleton from '../components/ui/Skeleton.svelte';
import Table from '../components/ui/Table.svelte';
import { api } from '../lib/app.ts';
import { activityLog } from '../lib/operations.svelte.ts';

const list = activityLog(api);
let group = $state<ActivityGroup | 'all'>('all');
let query = $state('');
const filtering = $derived(group !== 'all' || query.trim() !== '');
$effect(() => {
	const next = group,
		q = query.trim();
	const apply = () => {
		list.filters.group = next === 'all' ? undefined : next;
		list.filters.q = q;
		void list.apply();
	};
	if (!q) return untrack(apply);
	const timer = setTimeout(apply, 200);
	return () => clearTimeout(timer);
});
</script>

<div class="page">
	<Panel flush>
		<div class="tools">
			<Segmented label="按类型筛选" size="sm" bind:value={group} options={activityGroups} />
			<div class="search">
				<Input size="sm" icon={Search} type="search" name="q" maxlength={activityQueryMaxLength} placeholder="找对象或操作者" aria-label="找对象或操作者" bind:value={query} />
			</div>
			<Button variant="ghost" size="sm" icon={RefreshCw} busy={list.busy} onclick={() => list.load()}>刷新</Button>
		</div>
		<div class="feedback"><Feedback task={list} quiet retry={() => list.load()} /></div>
		{#if list.items.length}
			<Table caption="操作记录" compact busy={list.busy}>
				{#snippet head()}
					<tr><th>时间</th><th>操作者</th><th>做了什么</th><th>对象</th></tr>
				{/snippet}
				{#each list.items as item (item.id)}
					<tr>
						<td class="nowrap muted"><time datetime={item.createdAt} title={fullTime(item.createdAt)}>{when(item.createdAt)}</time></td>
						<td class="nowrap">{item.actor}</td>
						<td class={['act', actionTone(item.action)]}>{actionLabel[item.action]}</td>
						<td class="subject">{#if item.subject}「{item.subject}」{:else}<span class="none">—</span>{/if}</td>
					</tr>
				{/each}
			</Table>
		{:else if filtering && !list.busy && !list.error}
			<EmptyState compact title="没有符合的记录" description="换个类型或关键词看看。" />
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
	.feedback:not(:empty) {
		padding: var(--s-3) var(--s-4) 0;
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
