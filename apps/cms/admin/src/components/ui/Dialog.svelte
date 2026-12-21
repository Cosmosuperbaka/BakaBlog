<script lang="ts">
import X from '@lucide/svelte/icons/x';
import type { Snippet } from 'svelte';
import Button from './Button.svelte';

/**
 * 模态对话框，用原生 <dialog>：打开时页面其余部分不可操作，Tab 只在框内与浏览器之间走，
 * Esc 关闭，关闭后焦点回到打开它的元素。busy 时不许关（提交到一半）。
 * 初始焦点落在第一个可聚焦元素上，想换就给那个元素加 autofocus。
 */
let {
	open = $bindable(false),
	title,
	description,
	size = 'md',
	busy = false,
	/** 页脚的按钮，主要动作放最右。 */
	actions,
	onclose,
	children,
}: {
	open?: boolean | undefined;
	title: string;
	description?: string | undefined;
	size?: 'sm' | 'md' | 'lg' | undefined;
	busy?: boolean | undefined;
	actions?: Snippet | undefined;
	onclose?: (() => void) | undefined;
	children?: Snippet | undefined;
} = $props();

let dialog: HTMLDialogElement;
const uid = $props.id();

$effect(() => {
	if (open && !dialog.open) dialog.showModal();
	else if (!open && dialog.open) dialog.close();
});

function dismiss() {
	if (busy) return;
	open = false;
}
// 在框外按下并松开才算点了遮罩；从框里拖选文字拖到外面不算。
let downOutside = false;
function outside(event: PointerEvent) {
	return event.target === dialog;
}
</script>

<dialog
	bind:this={dialog}
	class={['dialog', size]}
	aria-labelledby={`dialog-${uid}`}
	aria-describedby={description ? `dialog-${uid}-desc` : undefined}
	aria-busy={busy || undefined}
	oncancel={(event) => {
		event.preventDefault();
		dismiss();
	}}
	onclose={() => {
		open = false;
		onclose?.();
	}}
	onpointerdown={(event) => (downOutside = outside(event))}
	onpointerup={(event) => {
		if (downOutside && outside(event)) dismiss();
		downOutside = false;
	}}
>
	<div class="sheet">
		<header class="head">
			<div class="titles">
				<h2 id={`dialog-${uid}`}>{title}</h2>
				{#if description}<p class="desc" id={`dialog-${uid}-desc`}>{description}</p>{/if}
			</div>
		</header>
		{#if children}<div class="body">{@render children()}</div>{/if}
		{#if actions}<footer class="foot">{@render actions()}</footer>{/if}
		<!-- 关闭按钮排在最后：打开时焦点先落到内容里，而不是这颗叉上。 -->
		<span class="close"><Button variant="ghost" size="sm" icon={X} label="关闭" disabled={busy} onclick={dismiss} /></span>
	</div>
</dialog>

<style>
	.dialog {
		inline-size: min(calc(100vw - 2rem), 32rem);
		max-block-size: min(calc(100dvh - 3rem), 48rem);
		margin: auto;
		padding: 0;
		border: 1px solid var(--ink);
		background-color: var(--paper);
		color: var(--ink);
		opacity: 0;
		transform: translateY(0.5rem) scale(0.985);
		transition:
			opacity var(--t-2) var(--ease-rise),
			transform var(--t-2) var(--ease-rise),
			overlay var(--t-2) allow-discrete,
			display var(--t-2) allow-discrete;
	}
	.sm {
		inline-size: min(calc(100vw - 2rem), 26rem);
	}
	.lg {
		inline-size: min(calc(100vw - 2rem), 48rem);
	}
	.dialog[open] {
		opacity: 1;
		transform: none;
	}
	@starting-style {
		.dialog[open] {
			opacity: 0;
			transform: translateY(0.5rem) scale(0.985);
		}
	}
	.dialog::backdrop {
		background-color: color-mix(in oklab, var(--ink) 35%, transparent);
		opacity: 0;
		transition:
			opacity var(--t-2) var(--ease-rise),
			overlay var(--t-2) allow-discrete,
			display var(--t-2) allow-discrete;
	}
	.dialog[open]::backdrop {
		opacity: 1;
	}
	@starting-style {
		.dialog[open]::backdrop {
			opacity: 0;
		}
	}
	.sheet {
		position: relative;
		display: flex;
		flex-direction: column;
		max-block-size: inherit;
		padding-block-start: 3px;
	}
	/* 顶上一道双线，与页眉同一种线，打开时画出来。 */
	.sheet::before {
		content: "";
		position: absolute;
		inset-inline: 0;
		inset-block-start: 0;
		border-block-start: var(--rule-double);
		transform-origin: 0 50%;
		animation: ui-draw var(--t-rise) var(--ease-slide);
	}
	.head {
		padding: var(--s-4) calc(var(--ctl-h-sm) + var(--s-5)) var(--s-2) var(--s-5);
	}
	.close {
		position: absolute;
		inset-block-start: var(--s-3);
		inset-inline-end: var(--s-3);
	}
	.titles {
		display: grid;
		gap: 0.25rem;
		padding-block-start: 0.2rem;
	}
	h2 {
		font-size: var(--fs-2);
	}
	.desc {
		color: var(--ink-soft);
		font-family: var(--f-serif);
		font-weight: 400;
		font-size: var(--fs--1);
	}
	.body {
		overflow: auto;
		padding: var(--s-3) var(--s-5) var(--s-5);
	}
	.foot {
		display: flex;
		justify-content: flex-end;
		flex-wrap: wrap;
		gap: var(--s-2);
		padding: var(--s-3) var(--s-5);
		border-block-start: 1px solid var(--line);
		background-color: var(--paper-lo);
	}
</style>
