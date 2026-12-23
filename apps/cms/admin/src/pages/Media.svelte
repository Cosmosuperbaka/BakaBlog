<script lang="ts">
import { type Media, mediaListQuerySchema } from '@bakablog/contract';
import { onMount } from 'svelte';
import Feedback from '../components/Feedback.svelte';
import MediaDetail from '../components/media/MediaDetail.svelte';
import MediaGrid from '../components/media/MediaGrid.svelte';
import Uploader from '../components/media/Uploader.svelte';
import Pager from '../components/Pager.svelte';
import SearchBox from '../components/SearchBox.svelte';
import Button from '../components/ui/Button.svelte';
import Count from '../components/ui/Count.svelte';
import EmptyState from '../components/ui/EmptyState.svelte';
import Panel from '../components/ui/Panel.svelte';
import Segmented from '../components/ui/Segmented.svelte';
import Skeleton from '../components/ui/Skeleton.svelte';
import { admin, api } from '../lib/app.ts';
import { listAddress } from '../lib/list-address.svelte.ts';
import { mediaLibrary } from '../lib/media.svelte.ts';

const model = mediaLibrary(api);
const { list, queue } = model;
const start = listAddress(admin, list, mediaListQuerySchema, { usage: 'all', q: undefined });
let top = $state<HTMLElement>();
onMount(() => {
	void list.open(start);
	return queue.dispose;
});

const usages = [
	{ value: 'all' as const, label: '全部' },
	{ value: 'unused' as const, label: '没用到的' },
];
const current = $derived<Media | null>(
	list.items.find((item) => item.id === model.selected) ?? null,
);
function clear() {
	list.filters.q = undefined;
	list.filters.usage = 'all';
	void list.apply();
}
</script>

<div class="media enter">
	<Uploader {queue} />

	<div class="filters">
		<div class="q"><SearchBox {list} label="按文件名搜索" placeholder="按文件名找" /></div>
		<Segmented label="按引用筛选" name="usage" size="sm" options={usages} bind:value={list.filters.usage} onchange={() => list.apply()} />
		{#if list.items.length}<span class="count appear">共 <Count value={list.total} /> 张</span>{/if}
	</div>

	<div class="body" class:with-detail={!!current}>
		<div class="col">
			<Panel flush>
				<div class="pad" bind:this={top} tabindex="-1" role="group" aria-label={`第 ${list.page} 页`}>
					<Feedback task={list} quiet retry={() => list.retry()} />
					{#if list.items.length}
						<MediaGrid
							items={list.items}
							selected={model.selected}
							busy={list.busy}
							label="媒体库里的图片"
							onselect={(item) => void model.inspect(item.id)}
						/>
					{:else if !list.applied || list.busy}
						<Skeleton block="18rem" label="正在读取媒体库" />
					{:else if !list.error}
						{#if list.applied.q || list.applied.usage === 'unused'}
							<EmptyState compact title="没有符合条件的图片" description="换个文件名，或者看全部。">
								{#snippet actions()}<Button onclick={clear}>看全部</Button>{/snippet}
							</EmptyState>
						{:else}
							<EmptyState title="媒体库还是空的" description="上传的图片会排在这里，文章、关于页与头像都从这里取用。" />
						{/if}
					{/if}
				</div>
			</Panel>
			<Pager {list} {top} />
		</div>
		{#if current}
			<aside class="side" aria-label="图片详情">
				{#key current.id}<div class="appear"><MediaDetail item={current} {model} /></div>{/key}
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
		display: grid;
		gap: var(--s-3);
		padding: var(--s-4);
		outline: none;
	}
	.side {
		position: sticky;
		inset-block-start: var(--s-4);
		max-block-size: calc(100dvh - 2 * var(--s-4));
		overflow-y: auto;
		padding: var(--s-4);
		border: 1px solid var(--line);
		background: var(--paper);
		scrollbar-width: thin;
		animation: ui-rise var(--t-3) var(--ease-rise);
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
</style>
