<script lang="ts">
import type { Media } from '@bakablog/contract';
import { describe } from '../lib/api.ts';
import { imageTypes, loadMedia, mediaIndex, uploadMedia } from '../lib/media.svelte.ts';
import { toast } from '../lib/state.svelte.ts';

let { open = $bindable(false), onpick }: { open: boolean; onpick: (media: Media) => void } =
	$props();

let dialog: HTMLDialogElement;
let uploading = $state(false);

$effect(() => {
	if (open && !dialog.open) {
		dialog.showModal();
		loadMedia().catch((error) => toast(describe(error), 'error'));
	} else if (!open && dialog.open) dialog.close();
});

function pick(media: Media) {
	open = false;
	onpick(media);
}

async function upload(event: Event) {
	const input = event.currentTarget as HTMLInputElement;
	const file = input.files?.[0];
	input.value = '';
	if (!file) return;
	uploading = true;
	try {
		pick(await uploadMedia(file));
	} catch (error) {
		toast(describe(error), 'error');
	} finally {
		uploading = false;
	}
}
</script>

<dialog class="modal wide" bind:this={dialog} onclose={() => (open = false)}>
	<div class="modal-body">
		<div class="head">
			<h2>选一张图片</h2>
			<label class="btn small" class:busy={uploading}>
				{uploading ? '正在上传…' : '上传新图片'}
				<input class="visually-hidden" type="file" accept={imageTypes} onchange={upload} disabled={uploading} />
			</label>
			<button class="btn quiet small" onclick={() => (open = false)}>关闭</button>
		</div>
		{#if !mediaIndex.loaded}
			<p class="loading">正在读取…</p>
		{:else if mediaIndex.items.length === 0}
			<p class="empty">媒体库还是空的。上传一张图片，它会出现在这里。</p>
		{:else}
			<ul class="grid">
				{#each mediaIndex.items as media (media.id)}
					<li>
						<button onclick={() => pick(media)} title={media.filename}>
							<img src={media.path} alt={media.filename} loading="lazy" />
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</dialog>

<style>
	.head {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}
	.head h2 {
		flex: 1;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(7rem, 1fr));
		gap: 0.6rem;
		max-height: 60dvh;
		overflow-y: auto;
		padding: 2px;
	}
	.grid button {
		display: block;
		width: 100%;
		aspect-ratio: 1;
		border-radius: 6px;
		overflow: hidden;
		background: var(--paper-sunk);
		transition: scale var(--fast) var(--ease-out);
	}
	.grid button:hover {
		scale: 1.04;
	}
	.grid img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
</style>
