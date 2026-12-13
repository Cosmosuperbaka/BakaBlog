<script lang="ts">
import Check from '@lucide/svelte/icons/check';
import Button from '../ui/Button.svelte';
import Dialog from '../ui/Dialog.svelte';
import EmptyState from '../ui/EmptyState.svelte';
import { mediaIndex } from './media-index.svelte.ts';

/**
 * 从媒体库里挑图：点一张是选中、再点取消，确定时一次交出全部选中的 ID。
 * 用在需要往列表里添图的地方（短记配图、相册照片）。
 */
let {
	open = $bindable(false),
	onpick,
	title = '从媒体库选图',
}: {
	open?: boolean;
	onpick: (ids: string[]) => void;
	title?: string;
} = $props();

let chosen = $state<string[]>([]);
$effect(() => {
	if (open) chosen = [];
});

function toggle(id: string) {
	chosen = chosen.includes(id) ? chosen.filter((other) => other !== id) : [...chosen, id];
}
function confirm() {
	onpick(chosen);
	open = false;
}
</script>

<Dialog bind:open {title} description="可以一次选几张，按选的先后加进去。" size="lg">
	{#if mediaIndex.items.length === 0}
		<EmptyState compact title="媒体库里还没有图片" description="先到「媒体库」上传，再回来选。" />
	{:else}
		<ul class="grid" aria-label="媒体库">
			{#each mediaIndex.items as media (media.id)}
				{@const order = chosen.indexOf(media.id)}
				<li>
					<button type="button" class={['cell', order >= 0 && 'on']} aria-pressed={order >= 0} onclick={() => toggle(media.id)}>
						<img src={media.path} alt="" width={media.width} height={media.height} loading="lazy" decoding="async" />
						<span class="name">{media.filename}</span>
						{#if order >= 0}<span class="order num" aria-hidden="true">{order + 1}</span>{/if}
					</button>
				</li>
			{/each}
		</ul>
	{/if}
	{#snippet actions()}
		<Button variant="ghost" onclick={() => (open = false)}>取消</Button>
		<Button variant="primary" icon={Check} disabled={chosen.length === 0} onclick={confirm}>添加{chosen.length ? ` ${chosen.length} 张` : ''}</Button>
	{/snippet}
</Dialog>

<style>
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
		gap: var(--s-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.cell {
		position: relative;
		display: grid;
		gap: 0.3rem;
		inline-size: 100%;
		padding: 0.35rem;
		border: 1px solid var(--line);
		border-radius: var(--r-seal);
		background-color: var(--paper-hi);
		color: var(--ink-soft);
		font: inherit;
		font-size: var(--fs--2);
		cursor: pointer;
		transition: border-color var(--t-1) var(--ease-out), background-color var(--t-1) var(--ease-out);
	}
	.cell:hover {
		border-color: var(--line-strong);
	}
	.cell.on {
		border-color: var(--ultramarine);
		background-color: color-mix(in oklab, var(--ultramarine) 9%, var(--paper-hi));
		color: var(--ink);
	}
	.cell:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	img {
		inline-size: 100%;
		block-size: auto;
		aspect-ratio: 1;
		object-fit: cover;
		background-color: var(--paper-lo);
	}
	.name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.order {
		position: absolute;
		inset-block-start: 0.6rem;
		inset-inline-end: 0.6rem;
		display: grid;
		place-items: center;
		inline-size: 1.4rem;
		block-size: 1.4rem;
		border-radius: var(--r-round);
		background-color: var(--ultramarine);
		color: var(--chalk-hi);
		font-size: var(--fs--2);
	}
</style>
