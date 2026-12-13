<script lang="ts">
import { type Channel, channelNotes, channelSchema, type PostStatus } from '@bakablog/contract';
import PenLine from '@lucide/svelte/icons/pen-line';
import Search from '@lucide/svelte/icons/search';
import { onMount } from 'svelte';
import Feedback from '../components/Feedback.svelte';
import Pager from '../components/Pager.svelte';
import PostRow from '../components/post/PostRow.svelte';
import { siteIndex } from '../components/post/site-index.svelte.ts';
import TrashRow from '../components/post/TrashRow.svelte';
import Button from '../components/ui/Button.svelte';
import EmptyState from '../components/ui/EmptyState.svelte';
import Input from '../components/ui/Input.svelte';
import Panel from '../components/ui/Panel.svelte';
import Segmented from '../components/ui/Segmented.svelte';
import Select from '../components/ui/Select.svelte';
import Skeleton from '../components/ui/Skeleton.svelte';
import Table from '../components/ui/Table.svelte';
import { editPath } from '../lib/admin.svelte.ts';
import { admin, api } from '../lib/app.ts';
import { posts } from '../lib/posts.svelte.ts';

const trash = admin.route.page === 'trash';
const model = posts(api, trash);
const { list, action } = model;
let loaded = $state(false);
onMount(() => {
	void list.load().then(() => (loaded = true));
	void siteIndex.load(api);
});

const statuses: { value: PostStatus | undefined; label: string }[] = [
	{ value: undefined, label: '全部' },
	{ value: 'draft', label: '草稿' },
	{ value: 'scheduled', label: '定时' },
	{ value: 'published', label: '已发布' },
];
const channels = [
	...channelSchema.options.map((value) => ({ value, label: channelNotes[value].name })),
];
const tags = $derived(siteIndex.tags.map((tag) => ({ value: tag, label: tag })));
const filtered = $derived(
	!!(list.filters.status || list.filters.channel || list.filters.tag || list.filters.q),
);

// 搜索框停笔半秒再查，下拉与分段选中即查。
let typing: ReturnType<typeof setTimeout> | undefined;
function search() {
	clearTimeout(typing);
	typing = setTimeout(() => void list.apply(), 400);
}
function clear() {
	list.filters.status = undefined;
	list.filters.channel = undefined as Channel | undefined;
	list.filters.tag = undefined;
	list.filters.q = undefined;
	void list.apply();
}
</script>

<div class="posts">
	{#if !trash}
		<form class="filters" role="search" onsubmit={(event) => { event.preventDefault(); void list.apply(); }}>
			<Segmented label="按状态筛选" name="status" options={statuses} bind:value={list.filters.status} onchange={() => list.apply()} />
			<Select name="channel" size="sm" placeholder="全部栏目" options={channels} bind:value={list.filters.channel} onchange={() => list.apply()} aria-label="按栏目筛选" />
			<Select name="tag" size="sm" placeholder="全部标签" options={tags} bind:value={list.filters.tag} onchange={() => list.apply()} aria-label="按标签筛选" />
			<div class="q">
				<Input name="q" size="sm" icon={Search} placeholder="搜标题、摘要与正文" bind:value={list.filters.q} oninput={search} aria-label="搜索文章" />
			</div>
			<Button variant="primary" icon={PenLine} href={editPath(null)}>写文章</Button>
		</form>
	{:else}
		<p class="lead">移进回收站的文章保留三十天，期间可以恢复为草稿；到期连同历史版本一起清除。</p>
	{/if}

	<Feedback task={action} quiet />

	<Panel flush>
		{#if !loaded && list.busy}
			<div class="skeleton"><Skeleton rows={6} label="正在读取文章" /></div>
		{:else if !loaded && list.error}
			<div class="skeleton"><Feedback task={list} retry={() => list.load()} /></div>
		{:else if list.items.length === 0}
			{#if trash}
				<EmptyState title="回收站是空的" description="删掉的文章会先放在这里，三十天内都能拿回来。" />
			{:else if filtered}
				<EmptyState compact title="没有符合条件的文章" description="换个筛选条件，或者清掉筛选看全部。">
					{#snippet actions()}<Button onclick={clear}>清除筛选</Button>{/snippet}
				</EmptyState>
			{:else}
				<EmptyState title="还没有文章" description="写下第一篇，它的那枝花会按发表的月份开出来。">
					{#snippet actions()}<Button variant="primary" icon={PenLine} href={editPath(null)}>写文章</Button>{/snippet}
				</EmptyState>
			{/if}
		{:else}
			<Table caption={trash ? '回收站里的文章' : '文章'} busy={list.busy || action.busy} compact>
				{#snippet head()}
					<tr>
						<th scope="col">标题</th>
						<th scope="col">栏目</th>
						{#if trash}
							<th scope="col">移入时间</th>
						{:else}
							<th scope="col">状态</th>
							<th scope="col">标签</th>
							<th scope="col">更新</th>
						{/if}
						<th scope="col"><span class="sr-only">操作</span></th>
					</tr>
				{/snippet}
				{#each list.items as item (item.id)}
					{#if trash}
						<TrashRow {item} {model} />
					{:else}
						<PostRow {item} {model} />
					{/if}
				{/each}
			</Table>
		{/if}
		{#snippet footer()}
			{#if list.total > list.limit}<Pager {list} />{:else if list.items.length}<p class="total">共 {list.total} 篇</p>{/if}
		{/snippet}
	</Panel>
</div>

<style>
	.posts {
		display: grid;
		gap: var(--s-4);
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--s-2) var(--s-3);
	}
	.filters :global(select) {
		min-inline-size: 7.5rem;
	}
	.q {
		flex: 1 1 14rem;
		max-inline-size: 22rem;
		margin-inline-end: auto;
	}
	.lead {
		color: var(--ink-soft);
		font-family: var(--f-kai);
		font-weight: var(--w-kai);
	}
	.skeleton {
		padding: var(--s-4) var(--s-5);
	}
	.total {
		color: var(--ink-soft);
		font-size: var(--fs--1);
		text-align: end;
	}
	.sr-only {
		position: absolute;
		inline-size: 1px;
		block-size: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
