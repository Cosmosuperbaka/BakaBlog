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
	readerOrigin,
	onclose,
}: {
	title?: string;
	value: string;
	media: ReadonlyMap<string, MediaInfo> | undefined;
	posts: ReadonlyMap<string, PostCard> | undefined;
	readerOrigin: string | null;
	onclose: () => void;
} = $props();

function open(dialog: HTMLDialogElement) {
	dialog.showModal();
}
let dialog: HTMLDialogElement;
/** 关上后先把淡出走完，再让外面把它拿掉；焦点由浏览器立刻还回正文，不用等。 */
async function closed() {
	await Promise.allSettled(dialog.getAnimations().map((animation) => animation.finished));
	onclose();
}
</script>

<dialog bind:this={dialog} {@attach open} aria-label="预览" onclose={closed}>
	<header>
		<p>预览</p>
		<Button size="sm" icon={X} onclick={() => dialog.close()}>关闭</Button>
	</header>
	<div class="paper">
		{#if title}<h1>{title}</h1>{/if}
		<Preview {value} {media} {posts} {readerOrigin} />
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
		opacity: 0;
		transform: translateY(var(--rise));
		transition:
			opacity var(--t-2) var(--ease-rise),
			transform var(--t-2) var(--ease-rise),
			overlay var(--t-2) allow-discrete,
			display var(--t-2) allow-discrete;
	}
	dialog[open] {
		opacity: 1;
		transform: none;
	}
	@starting-style {
		dialog[open] {
			opacity: 0;
			transform: translateY(var(--rise));
		}
	}
	header {
		position: sticky;
		inset-block-start: 0;
		z-index: 2;
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0.625rem var(--gutter) calc(0.625rem + 3px);
		background: var(--paper);
	}
	header::after {
		content: '';
		position: absolute;
		inset-inline: 0;
		inset-block-end: 0;
		border-block-end: var(--rule-double);
		transform-origin: 0 50%;
		animation: ui-draw var(--t-rise) var(--ease-slide);
	}
	header p {
		font-family: var(--f-bold);
		font-weight: 700;
	}
	h1 {
		inline-size: round(down, min(100% - 2 * var(--gutter), var(--column)), var(--fs-body));
		margin: 3.5rem auto 0.5rem;
		font-family: var(--f-black);
		font-size: clamp(1.75rem, 1.2rem + 2.4vw, 2.75rem);
		font-weight: 900;
		line-height: 1.35;
		text-wrap: balance;
	}
</style>
