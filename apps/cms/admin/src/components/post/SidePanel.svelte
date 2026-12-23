<script lang="ts">
import X from '@lucide/svelte/icons/x';
import type { Snippet } from 'svelte';
import { on } from 'svelte/events';
import Button from '../ui/Button.svelte';

/**
 * 编辑页右栏：宽窗口常驻，窄窗口收成从右边滑出来的抽屉。
 * 打开时焦点进到抽屉里，按 Esc 收起，焦点交给开关它的按钮（aria-controls 指着这里的那个）。
 * 开着时仍能边写边改；手机上它几乎盖住了正文，底下铺一层遮罩，点一下就收起。
 * 要定位到里面的某一栏时自己打开。
 */
let {
	id,
	open = $bindable(false),
	title,
	children,
}: { id: string; open?: boolean; title: string; children: Snippet } = $props();

let panel: HTMLElement;
$effect(() => {
	if (open) panel.focus({ preventScroll: true });
	else if (panel.contains(document.activeElement))
		document.querySelector<HTMLElement>(`[aria-controls="${id}"]`)?.focus({ preventScroll: true });
});

function keydown(event: KeyboardEvent) {
	// 里面还能弹出选图的对话框，那时 Esc 只关对话框。
	if (event.key !== 'Escape' || (event.target as Element).closest('dialog')) return;
	open = false;
}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class={['scrim', open && 'on']} onmousedown={(event) => event.preventDefault()} onclick={() => (open = false)}></div>
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<aside
	{id}
	bind:this={panel}
	{@attach (node) => on(node, 'reveal', () => (open = true))}
	class={['side', open && 'open']}
	tabindex="-1"
	aria-label={title}
	onkeydown={keydown}
>
	<div class="head">
		<h2>{title}</h2>
		<span class="close"><Button size="sm" variant="ghost" icon={X} label={`收起${title}`} onclick={() => (open = false)} /></span>
	</div>
	{@render children()}
</aside>

<style>
	.side {
		position: sticky;
		inset-block-start: var(--bar-h);
		align-self: start;
		box-sizing: border-box;
		block-size: calc(100dvh - var(--bar-h));
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-width: thin;
		padding: 1.25rem 1.25rem 2rem;
		border-inline-start: 1px solid var(--ink);
		outline: none;
		background: var(--paper-lo);
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-block-end: 1rem;
	}
	h2 {
		font-size: 1.125rem;
	}
	.close,
	.scrim {
		display: none;
	}
	@media (width < 62rem) {
		.close {
			display: contents;
		}
		.side {
			position: fixed;
			inset: var(--bar-h) 0 0 auto;
			z-index: 4;
			inline-size: min(22rem, 100vw);
			visibility: hidden;
			translate: 100% 0;
			transition:
				translate var(--t-3) var(--ease-rise),
				visibility var(--t-3);
		}
		/* 打开时马上可见，焦点才进得去；收起时等滑完再藏。 */
		.side.open {
			visibility: visible;
			translate: 0 0;
			transition-duration: var(--t-3), 0s;
		}
	}
	@media (width < 48rem) {
		.scrim {
			position: fixed;
			inset: var(--bar-h) 0 0;
			z-index: 4;
			display: block;
			visibility: hidden;
			background-color: color-mix(in oklab, var(--ink) 35%, transparent);
			opacity: 0;
			touch-action: none;
			transition:
				opacity var(--t-3) var(--ease-rise),
				visibility var(--t-3);
		}
		.scrim.on {
			visibility: visible;
			opacity: 1;
		}
	}
</style>
