<script lang="ts">
import { type PostStatus, postStatusSchema } from '@bakablog/contract';
import Search from '@lucide/svelte/icons/search';
import { onMount } from 'svelte';
import Feedback from '../components/Feedback.svelte';
import Pager from '../components/Pager.svelte';
import PostRow from '../components/post/PostRow.svelte';
import TrashRow from '../components/post/TrashRow.svelte';
import PageHead from '../components/shell/PageHead.svelte';
import Button from '../components/ui/Button.svelte';
import EmptyState from '../components/ui/EmptyState.svelte';
import Input from '../components/ui/Input.svelte';
import Skeleton from '../components/ui/Skeleton.svelte';
import Table from '../components/ui/Table.svelte';
import Tabs from '../components/ui/Tabs.svelte';
import { editPath, paths } from '../lib/admin.svelte.ts';
import { admin, api } from '../lib/app.ts';
import { posts } from '../lib/posts.svelte.ts';

type Filter = 'all' | PostStatus | 'trash';

const trash = admin.route.page === 'trash';
const model = posts(api, trash, admin.summary);
const { list, action } = model;
let loaded = $state(false);
onMount(() => {
	// 从回收站点回某个状态时，状态写在地址里。
	const status = postStatusSchema.safeParse(new URLSearchParams(location.search).get('status'));
	if (!trash && status.success) list.filters.status = status.data;
	void list.apply().then(() => (loaded = true));
	return () => clearTimeout(typing);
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
// 搜索框停笔半秒再查，页签选中即查。
let typing: ReturnType<typeof setTimeout> | undefined;
function search() {
	clearTimeout(typing);
	typing = setTimeout(() => void list.apply(), 400);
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
	{#if !trash}
		<form class="search" role="search" onsubmit={(event) => { event.preventDefault(); clearTimeout(typing); void list.apply(); }}>
			<Input name="q" size="sm" icon={Search} placeholder="标题、摘要或正文" bind:value={list.filters.q} oninput={search} aria-label="搜索文章" />
		</form>
	{/if}
</div>

{#if trash}<p class="lead">文章在回收站里保留三十天，期间可以恢复为草稿；到期连同历史版本一起清除。</p>{/if}
<Feedback task={action} quiet />

{#if !loaded && !list.error}
	<Skeleton rows={6} label="正在读取文章" />
{:else if list.error && list.items.length === 0}
	<Feedback task={list} quiet retry={() => list.load()} />
{:else if list.items.length === 0}
	{#if trash}
		<EmptyState title="回收站是空的" description="删掉的文章会先放在这里，三十天内都能拿回来。" />
	{:else if list.filters.status || list.filters.q}
		<EmptyState title="没有符合条件的文章" description="换个状态或关键词，或者看看全部文章。">
			{#snippet actions()}<Button onclick={clear}>看全部文章</Button>{/snippet}
		</EmptyState>
	{:else}
		<EmptyState title="还没有文章" description="从第一篇开始写吧，没写完会自动存成草稿。">
			{#snippet actions()}<Button variant="primary" href={editPath(null)}>新建文章</Button>{/snippet}
		</EmptyState>
	{/if}
{:else}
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
	{#if list.total > list.limit || list.error}<div class="pager"><Pager {list} /></div>{/if}
{/if}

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
	.pager {
		margin-block-start: var(--s-4);
	}
	@media (width < 40rem) {
		.search {
			inline-size: 100%;
		}
	}
</style>
