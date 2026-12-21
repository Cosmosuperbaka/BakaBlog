<script lang="ts">
import type { MediaInfo, PostCard } from '@bakablog/markdown/render';
import X from '@lucide/svelte/icons/x';
import Button from '../../components/ui/Button.svelte';
import Preview from './Preview.svelte';

/** 占满窗口的预览。用原生模态框，Esc 关闭，关闭后焦点回到正文。 */
let {
	title = '',
	value,
	media,
	posts,
	onclose,
}: {
	title?: string;
	value: string;
	media: ReadonlyMap<string, MediaInfo> | undefined;
	posts: ReadonlyMap<string, PostCard> | undefined;
	onclose: () => void;
} = $props();

function open(dialog: HTMLDialogElement) {
	dialog.showModal();
}
let dialog: HTMLDialogElement;
</script>

<dialog bind:this={dialog} {@attach open} aria-label="预览" {onclose}>
	<header>
		<p>预览</p>
		<Button size="sm" icon={X} onclick={() => dialog.close()}>关闭</Button>
	</header>
	<div class="paper">
		{#if title}<h1>{title}</h1>{/if}
		<Preview {value} {media} {posts} />
	</div>
</dialog>

<style>
	dialog {
		box-sizing: border-box;
		inline-size: 100vw;
		max-inline-size: none;
		block-size: 100dvh;
		max-block-size: none;
		margin: 0;
		padding: 0;
		border: 0;
		overflow-y: auto;
		color: var(--ink);
		background: var(--paper);
	}
	header {
		position: sticky;
		inset-block-start: 0;
		z-index: 2;
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0.625rem var(--gutter);
		border-block-end: var(--rule-double);
		background: var(--paper);
	}
	header p {
		font-family: var(--f-bold);
		font-weight: 700;
	}
	h1 {
		box-sizing: border-box;
		max-inline-size: calc(var(--measure) * 1.125);
		margin: 3.5rem auto 0.5rem;
		padding-inline: var(--gutter);
		font-family: var(--f-black);
		font-size: clamp(1.75rem, 1.2rem + 2.4vw, 2.75rem);
		font-weight: 900;
		line-height: 1.35;
		text-wrap: balance;
	}
</style>
