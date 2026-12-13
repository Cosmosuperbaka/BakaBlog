<script lang="ts">
import type { Media } from '@bakablog/contract';
import Search from '@lucide/svelte/icons/search';
import { onMount } from 'svelte';
import Feedback from '../components/Feedback.svelte';
import MediaDetail from '../components/media/MediaDetail.svelte';
import MediaGrid from '../components/media/MediaGrid.svelte';
import Uploader from '../components/media/Uploader.svelte';
import Pager from '../components/Pager.svelte';
import Button from '../components/ui/Button.svelte';
import EmptyState from '../components/ui/EmptyState.svelte';
import Input from '../components/ui/Input.svelte';
import Panel from '../components/ui/Panel.svelte';
import Segmented from '../components/ui/Segmented.svelte';
import Skeleton from '../components/ui/Skeleton.svelte';
import { api } from '../lib/app.ts';
import { mediaLibrary } from '../lib/media.svelte.ts';

const model = mediaLibrary(api);
const { list, queue } = model;
let loaded = $state(false);
onMount(() => {
	list.filters.usage = 'all';
	void list.load().then(() => (loaded = true));
	return queue.dispose;
});

const usages = [
	{ value: 'all' as const, label: '全部' },
	{ value: 'unused' as const, label: '没用到的' },
];
const current = $derived<Media | null>(
	list.items.find((item) => item.id === model.selected) ?? null,
);
const filtered = $derived(!!list.filters.q || list.filters.usage === 'unused');

let typing: ReturnType<typeof setTimeout> | undefined;
function search() {
	clearTimeout(typing);
	typing = setTimeout(() => void list.apply(), 400);
}
function clear() {
	list.filters.q = undefined;
	list.filters.usage = 'all';
	void list.apply();
}
</script>

<div class="media">
	<Uploader {queue} />

	<form class="filters" role="search" onsubmit={(event) => { event.preventDefault(); void list.apply(); }}>
		<div class="q">
			<Input name="q" size="sm" icon={Search} placeholder="按文件名找" bind:value={list.filters.q} oninput={search} aria-label="按文件名搜索" />
		</div>
		<Segmented label="按引用筛选" name="usage" size="sm" options={usages} bind:value={list.filters.usage} onchange={() => list.apply()} />
		{#if loaded}<span class="count">共 {list.total} 张</span>{/if}
	</form>

	<div class="body" class:with-detail={!!current}>
		<div class="col">
			<Panel flush>
				<div class="pad">
					{#if !loaded && list.busy}
						<Skeleton block="18rem" label="正在读取媒体库" />
					{:else if !loaded && list.error}
						<Feedback task={list} retry={() => list.load()} />
					{:else if list.items.length === 0}
						{#if filtered}
							<EmptyState compact title="没有符合条件的图片" description="换个文件名，或者看全部。">
								{#snippet actions()}<Button onclick={clear}>看全部</Button>{/snippet}
							</EmptyState>
						{:else}
							<EmptyState title="媒体库还是空的" description="上传的图片会排在这里，文章、短记、相册都从这里取用。" />
						{/if}
					{:else}
						<MediaGrid
							items={list.items}
							selected={model.selected}
							busy={list.busy}
							label="媒体库里的图片"
							onselect={(item) => void model.inspect(item.id)}
						/>
					{/if}
				</div>
			</Panel>
			{#if list.total > list.limit}<Pager {list} />{/if}
		</div>
		{#if current}
			<aside class="side" aria-label="图片详情">
				<MediaDetail item={current} {model} />
			</aside>
		{/if}
	</div>
</div>

<style>
	.media {
		display: grid;
		gap: var(--s-4);
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--s-2) var(--s-3);
	}
	.q {
		flex: 0 1 18rem;
	}
	.count {
		margin-inline-start: auto;
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	.body {
		display: grid;
		gap: var(--s-4);
		align-items: start;
	}
	.with-detail {
		grid-template-columns: minmax(0, 1fr) 19rem;
	}
	.col {
		display: grid;
		gap: var(--s-3);
		min-inline-size: 0;
	}
	.pad {
		padding: var(--s-4);
	}
	.side {
		position: sticky;
		inset-block-start: var(--s-4);
		max-block-size: calc(100dvh - 2 * var(--s-4));
		overflow-y: auto;
		padding: var(--s-4);
		border: 1px solid var(--line);
		border-radius: var(--r-sheet);
		background: var(--paper);
		box-shadow: var(--shadow-sheet);
		scrollbar-width: thin;
		animation: side-in var(--t-2) var(--ease-out);
	}
	@keyframes side-in {
		from {
			opacity: 0;
			transform: translateX(8px);
		}
	}
	@media (width < 60rem) {
		.with-detail {
			grid-template-columns: minmax(0, 1fr);
		}
		.side {
			position: static;
			max-block-size: none;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.side {
			animation: none;
		}
	}
</style>
