<script lang="ts">
import { limits, type PostStatus, postListQuerySchema } from '@bakablog/contract';
import { onMount } from 'svelte';
import Feedback from '../components/Feedback.svelte';
import Pager from '../components/Pager.svelte';
import PostRow from '../components/post/PostRow.svelte';
import TrashRow from '../components/post/TrashRow.svelte';
import SearchBox from '../components/SearchBox.svelte';
import PageHead from '../components/shell/PageHead.svelte';
import Button from '../components/ui/Button.svelte';
import EmptyState from '../components/ui/EmptyState.svelte';
import Skeleton from '../components/ui/Skeleton.svelte';
import Table from '../components/ui/Table.svelte';
import Tabs from '../components/ui/Tabs.svelte';
import { editPath, paths } from '../lib/admin.svelte.ts';
import { admin, api } from '../lib/app.ts';
import { listAddress } from '../lib/list-address.svelte.ts';
import { posts } from '../lib/posts.svelte.ts';

type Filter = 'all' | PostStatus | 'trash';

const trash = admin.route.page === 'trash';
const model = posts(api, trash, admin.summary);
const { list, action } = model;
const start = listAddress(
	admin,
	list,
	postListQuerySchema,
	trash ? {} : { status: undefined, q: undefined },
);
let top = $state<HTMLElement>();
onMount(() => {
	void list.open(start);
});

const counts = $derived(admin.summary.stats?.posts);
const current = $derived<Filter>(trash ? 'trash' : (list.filters.status ?? 'all'));
const tabs = $derived.by(() => {
	const items: { key: Filter; label: string; count?: number | undefined; href?: string }[] = [
		{
			key: 'all',
			label: '全部',
			count: counts && counts.draft + counts.scheduled + counts.published,
		},
		{ key: 'published', label: '已发布', count: counts?.published },
		{ key: 'draft', label: '草稿', count: counts?.draft },
	];
	if (counts?.scheduled || current === 'scheduled')
		items.push({ key: 'scheduled', label: '定时', count: counts?.scheduled });
	if (trash)
		for (const item of items)
			item.href = item.key === 'all' ? paths.posts : `${paths.posts}?status=${item.key}`;
	items.push({ key: 'trash', label: '回收站', count: counts?.trashed, href: paths.trash });
	return items;
});

function pick(key: Filter) {
	list.filters.status = key === 'all' || key === 'trash' ? undefined : key;
	void list.apply();
}
function clear() {
	list.filters.status = undefined;
	list.filters.q = undefined;
	void list.apply();
}
</script>

<PageHead title="文章">
	{#snippet actions()}<Button variant="primary" href={editPath(null)}>新建文章</Button>{/snippet}
</PageHead>

<div class="filters">
	<Tabs label="按状态筛选" items={tabs} {current} onselect={pick} />
	{#if !trash}<div class="search"><SearchBox {list} label="搜索文章" placeholder="标题、正文或网址" /></div>{/if}
</div>

{#if trash}<p class="lead">文章在回收站里保留 {limits.trashDays} 天，期间可以恢复为草稿；到期连同历史版本一起清除。</p>{/if}
<Feedback task={action} quiet />

<div class="list" bind:this={top} tabindex="-1" role="group" aria-label={`第 ${list.page} 页`}>
	<Feedback task={list} quiet retry={() => list.retry()} />
	{#if list.items.length}
		<Table caption={trash ? '回收站里的文章' : '文章'} busy={list.busy || action.busy}>
			{#snippet head()}
				<tr>
					<th scope="col" class="wide">标题</th>
					<th scope="col">分类</th>
					{#if trash}
						<th scope="col">移入时间</th>
					{:else}
						<th scope="col">状态</th>
						<th scope="col">来源</th>
						<th scope="col">更新于</th>
					{/if}
					<th scope="col"><span class="sr-only">操作</span></th>
				</tr>
			{/snippet}
			<!-- 循环写在分支里面：行的退场过渡只认紧挨着它的那一层。 -->
			{#if trash}
				{#each list.items as item (item.id)}<TrashRow {item} {model} />{/each}
			{:else}
				{#each list.items as item (item.id)}<PostRow {item} {model} />{/each}
			{/if}
		</Table>
	{:else if !list.applied || list.busy}
		<Skeleton rows={6} label="正在读取文章" />
	{:else if !list.error}
		{#if trash}
			<EmptyState title="回收站是空的" description={`删掉的文章会先放在这里，${limits.trashDays} 天内都能拿回来。`} />
		{:else if list.applied.status || list.applied.q}
			<EmptyState title="没有符合条件的文章" description="换个状态或关键词，或者看看全部文章。">
				{#snippet actions()}<Button onclick={clear}>看全部文章</Button>{/snippet}
			</EmptyState>
		{:else}
			<EmptyState title="还没有文章" description="从第一篇开始写吧，没写完会自动存成草稿。">
				{#snippet actions()}<Button variant="primary" href={editPath(null)}>新建文章</Button>{/snippet}
			</EmptyState>
		{/if}
	{/if}
</div>
<Pager {list} {top} />

<style>
	.filters {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--s-3) var(--s-5);
		margin-block-end: var(--s-4);
	}
	.search {
		inline-size: 15rem;
	}
	.wide {
		inline-size: 48%;
	}
	.lead {
		margin-block-end: var(--s-4);
		color: var(--ink-soft);
	}
	.list {
		margin-block-end: var(--s-4);
		outline: none;
	}
	@media (width < 40rem) {
		.search {
			inline-size: 100%;
		}
	}
</style>
