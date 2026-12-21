<script lang="ts">
import ImageOff from '@lucide/svelte/icons/image-off';
import { mediaIndex } from '../../lib/media-index.svelte.ts';
import { develop } from '../ui/motion.ts';

/** 按媒体 ID 显示缩略图；ID 还没填、或在媒体库里找不到时是一块带图标的占位。 */
let { id, size = '3.5rem' }: { id: string; size?: string } = $props();

const media = $derived(mediaIndex.find(id));
</script>

<span class={['thumb', !media && 'empty']} style:--size={size} aria-hidden="true">
	{#if media}
		<img src={media.path} alt="" width={media.width} height={media.height} loading="lazy" decoding="async" {@attach develop} />
	{:else}
		<ImageOff size={18} strokeWidth={1.5} />
	{/if}
</span>

<style>
	.thumb {
		display: inline-grid;
		flex: none;
		place-items: center;
		inline-size: var(--size);
		block-size: var(--size);
		overflow: hidden;
		border: 1px solid var(--ink);
		background-color: var(--paper-lo);
		color: var(--ink-faint);
	}
	img {
		inline-size: 100%;
		block-size: 100%;
		object-fit: cover;
	}
</style>
