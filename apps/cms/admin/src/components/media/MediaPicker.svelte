<script lang="ts">
import type { Media } from '@bakablog/contract';
import Search from '@lucide/svelte/icons/search';
import { api } from '../../lib/app.ts';
import { mediaLibrary } from '../../lib/media.svelte.ts';
import { mediaIndex } from '../../lib/media-index.svelte.ts';
import Feedback from '../Feedback.svelte';
import Pager from '../Pager.svelte';
import { bytes } from '../time.ts';
import Button from '../ui/Button.svelte';
import Dialog from '../ui/Dialog.svelte';
import EmptyState from '../ui/EmptyState.svelte';
import Input from '../ui/Input.svelte';
import Skeleton from '../ui/Skeleton.svelte';
import MediaGrid from './MediaGrid.svelte';
import Uploader from './Uploader.svelte';

/**
 * 从媒体库挑图，或当场上传再挑，全站只有这一个选图对话框。
 * 点一张再「使用这张」，双击直接用。
 * 打开时才读媒体库，关掉就把上传队列收掉；刚传完的图会自动选上，省得再去网格里找。
 * 选出的图会顺手补进共用的媒体索引，缩略图与预览立刻认得。
 */
let {
	open = $bindable(false),
	title = '选一张图',
	initial = null,
	onpick,
	onclose,
}: {
	open?: boolean | undefined;
	title?: string | undefined;
	/** 打开时预先选中的媒体 ID。 */
	initial?: string | null | undefined;
	onpick: (media: Media) => void;
	/** 关上时调用，不论选没选。 */
	onclose?: (() => void) | undefined;
} = $props();

let model = $state<ReturnType<typeof mediaLibrary> | null>(null);
let chosen = $state.raw<Media | null>(null);
let seen = 0;

$effect(() => {
	if (!open) return;
	const library = mediaLibrary(api);
	model = library;
	chosen = null;
	seen = 0;
	void library.list.load(0).then(() => {
		chosen ??= library.list.items.find((item) => item.id === initial) ?? null;
	});
	// 列表留在框里跟着对话框一起淡出，下次打开时换成新读的一份。
	return () => library.queue.dispose();
});

// 新传完的图补进索引，并选中最后一张。
$effect(() => {
	const done =
		model?.queue.items.flatMap((item) =>
			item.status === 'done' && item.media ? [item.media] : [],
		) ?? [];
	if (done.length <= seen) return;
	const fresh = done.slice(seen);
	seen = done.length;
	for (const media of fresh) mediaIndex.add(media);
	chosen = fresh.at(-1) ?? chosen;
});

let typing: ReturnType<typeof setTimeout> | undefined;
function search() {
	clearTimeout(typing);
	typing = setTimeout(() => void model?.list.apply(), 400);
}

function use(picked: Media) {
	mediaIndex.add(picked);
	onpick(picked);
	open = false;
}
</script>

<Dialog bind:open {title} size="lg" {...onclose && { onclose }}>
	{#if model}
		{@const list = model.list}
		<div class="picker">
			<div class="top">
				<div class="q">
					<Input name="picker-q" size="sm" icon={Search} placeholder="按文件名找" bind:value={list.filters.q} oninput={search} aria-label="按文件名搜索" />
				</div>
				<Uploader queue={model.queue} compact />
			</div>
			<div class="scroll">
				{#if list.busy && list.items.length === 0}
					<Skeleton block="14rem" label="正在读取媒体库" />
				{:else if list.error && list.items.length === 0}
					<Feedback task={list} retry={() => list.load()} />
				{:else if list.items.length === 0}
					<EmptyState compact title={list.filters.q ? '没有这个名字的图' : '媒体库还是空的'} description="可以在上面直接上传。" />
				{:else}
					<MediaGrid
						items={list.items}
						selected={chosen?.id ?? null}
						busy={list.busy}
						label="可选的图片"
						onselect={(item) => (chosen = item)}
						onpick={use}
					/>
				{/if}
			</div>
			{#if list.total > list.limit}<Pager {list} />{/if}
		</div>
	{/if}
	{#snippet actions()}
		<p class="chosen" aria-live="polite">
			{#if chosen}
				<span class="file">{chosen.filename}</span>
				<span class="meta">{chosen.width} × {chosen.height} · {bytes(chosen.size)}</span>
			{:else}
				<span class="meta">还没选</span>
			{/if}
		</p>
		<Button onclick={() => (open = false)}>取消</Button>
		<Button variant="primary" disabled={!chosen} onclick={() => chosen && use(chosen)}>使用这张</Button>
	{/snippet}
</Dialog>

<style>
	.picker {
		display: grid;
		gap: var(--s-3);
	}
	.top {
		display: grid;
		grid-template-columns: minmax(0, 14rem) minmax(0, 1fr);
		gap: var(--s-3);
		align-items: center;
	}
	.scroll {
		max-block-size: min(26rem, 52dvh);
		overflow-y: auto;
		padding: 0.15rem;
		scrollbar-width: thin;
	}
	.chosen {
		display: grid;
		flex: 1;
		min-inline-size: 0;
		margin-inline-end: auto;
		font-size: var(--fs--1);
		line-height: 1.35;
	}
	.file {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.meta {
		color: var(--ink-soft);
		font-size: var(--fs--2);
		font-variant-numeric: tabular-nums;
	}
	@media (width < 40rem) {
		.top {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
