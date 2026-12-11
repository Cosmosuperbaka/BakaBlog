<script lang="ts">
import type { Media } from '@bakablog/contract';
import { onMount } from 'svelte';
import { flip } from 'svelte/animate';
import { scale } from 'svelte/transition';
import { ApiError, api, describe } from '../lib/api.ts';
import { formatBytes, formatDate } from '../lib/format.ts';
import { imageTypes, loadMedia, mediaIndex, uploadMedia } from '../lib/media.svelte.ts';
import { confirm, toast } from '../lib/state.svelte.ts';

let uploading = $state(0);
let dragging = $state(false);
let selected = $state<Media | null>(null);
let dialog = $state<HTMLDialogElement>();

onMount(() => {
	loadMedia(true).catch((error) => toast(describe(error), 'error'));
});

async function uploadAll(files: Iterable<File>) {
	for (const file of files) {
		uploading++;
		try {
			await uploadMedia(file);
		} catch (error) {
			toast(`${file.name}：${describe(error)}`, 'error');
		} finally {
			uploading--;
		}
	}
}
function onInput(event: Event) {
	const input = event.currentTarget as HTMLInputElement;
	uploadAll([...(input.files ?? [])]);
	input.value = '';
}
function onDrop(event: DragEvent) {
	event.preventDefault();
	dragging = false;
	uploadAll([...(event.dataTransfer?.files ?? [])]);
}

function open(media: Media) {
	selected = media;
	dialog?.showModal();
}
async function copy(text: string, what: string) {
	await navigator.clipboard.writeText(text);
	toast(`已复制${what}。`);
}
async function remove(media: Media) {
	dialog?.close();
	const ok = await confirm({
		title: '删除这张图片？',
		body: `${media.filename} 会从媒体库里删除，无法恢复。`,
		action: '删除',
		danger: true,
	});
	if (!ok) return;
	try {
		await api.deleteMedia(media.id);
		mediaIndex.items = mediaIndex.items.filter((item) => item.id !== media.id);
	} catch (error) {
		toast(
			error instanceof ApiError && error.code === 'conflict'
				? '还有文章、短记或历史版本在用这张图，先把引用去掉再删。'
				: describe(error),
			'error',
		);
	}
}
</script>

<div
	class="page"
	role="region"
	aria-label="媒体库"
	ondragover={(event) => {
		event.preventDefault();
		dragging = true;
	}}
	ondragleave={(event) => {
		if (event.currentTarget === event.target) dragging = false;
	}}
	ondrop={onDrop}
>
	<header class="page-head">
		<h1>媒体</h1>
		<p class="lede">{mediaIndex.loaded ? `${mediaIndex.items.length} 张图片` : ''}</p>
		<div class="actions">
			<label class="btn primary">
				{uploading ? `正在上传（剩 ${uploading} 张）…` : '上传图片'}
				<input class="visually-hidden" type="file" accept={imageTypes} multiple onchange={onInput} />
			</label>
		</div>
	</header>

	<div class="drop" class:dragging>
		{#if !mediaIndex.loaded}
			<p class="loading">正在读取…</p>
		{:else if mediaIndex.items.length === 0}
			<p class="empty">媒体库还是空的。把图片拖到这里，或者点右上角上传。</p>
		{:else}
			<ul class="grid">
				{#each mediaIndex.items as media (media.id)}
					<li animate:flip={{ duration: 280 }} in:scale={{ duration: 260, start: 0.9 }}>
						<button onclick={() => open(media)}>
							<img src={media.path} alt={media.filename} loading="lazy" />
							<span class="name small">{media.filename}</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</div>

<dialog class="modal wide" bind:this={dialog}>
	{#if selected}
		{@const media = selected}
		<div class="modal-body detail">
			<img src={media.path} alt={media.filename} />
			<div class="info">
				<h2>{media.filename}</h2>
				<p class="soft small num">
					{media.width} × {media.height}　{formatBytes(media.size)}　{formatDate(media.createdAt)}
				</p>
				<input class="input mono" readonly value={media.path} aria-label="图片路径" onfocus={(event) => event.currentTarget.select()} />
				<div class="modal-actions">
					<button class="btn" onclick={() => copy(`![](${media.path})`, ' Markdown')}>复制 Markdown</button>
					<button class="btn" onclick={() => copy(media.path, '路径')}>复制路径</button>
					<button class="btn danger" onclick={() => remove(media)}>删除</button>
					<button class="btn quiet" onclick={() => dialog?.close()}>关闭</button>
				</div>
			</div>
		</div>
	{/if}
</dialog>

<style>
	.drop {
		border-radius: 10px;
		outline: 2px dashed transparent;
		outline-offset: 8px;
		transition: outline-color var(--fast) ease;
		min-height: 40dvh;
	}
	.drop.dragging {
		outline-color: var(--tech);
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
		gap: 1rem;
	}
	.grid button {
		display: grid;
		gap: 0.3rem;
		width: 100%;
		text-align: left;
	}
	.grid img {
		width: 100%;
		aspect-ratio: 1;
		object-fit: cover;
		border-radius: 6px;
		background: var(--paper-sunk);
		transition:
			scale var(--base) var(--ease-out),
			box-shadow var(--base) ease;
	}
	.grid button:hover img {
		scale: 1.03;
		box-shadow: 0 10px 24px -14px color-mix(in srgb, var(--ink) 60%, transparent);
	}
	.name {
		color: var(--ink-soft);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.detail img {
		max-height: 50dvh;
		margin-inline: auto;
		border-radius: 6px;
	}
	.info {
		display: grid;
		gap: 0.6rem;
	}
	.info h2 {
		overflow-wrap: anywhere;
	}
	.modal-actions {
		flex-wrap: wrap;
	}
</style>
