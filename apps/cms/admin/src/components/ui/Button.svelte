<script lang="ts">
import type { LucideIcon } from '@lucide/svelte';
import type { Snippet } from 'svelte';
import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';
import Spinner from './Spinner.svelte';

type Props = {
	/** primary 墨底，一处只放一个；secondary 纸面描边；ghost 无边，用于行内与工具栏。 */
	variant?: 'primary' | 'secondary' | 'ghost' | undefined;
	size?: 'md' | 'sm' | undefined;
	/** 危险动作：换朱砂色，形制不变。 */
	danger?: boolean | undefined;
	icon?: LucideIcon | undefined;
	/** 仅图标的按钮必须给 label，作读屏名与悬停提示。 */
	label?: string | undefined;
	/** 处理中：显示小圈并禁用，防止重复提交。 */
	busy?: boolean | undefined;
	disabled?: boolean | undefined;
	/** 给出时渲染成链接，样式不变。 */
	href?: string | undefined;
	children?: Snippet | undefined;
} & Omit<HTMLButtonAttributes, 'children'> &
	Omit<HTMLAnchorAttributes, 'children' | 'type'>;

let {
	variant = 'secondary',
	size = 'md',
	danger = false,
	icon: Icon,
	label,
	busy = false,
	disabled = false,
	href,
	type = 'button',
	children,
	class: extra = '',
	...rest
}: Props = $props();

const only = $derived(!children);
const classes = $derived(
	['btn', variant, size, danger && 'danger', only && 'only', busy && 'busy', extra]
		.filter(Boolean)
		.join(' '),
);
</script>

{#snippet inner()}
	{#if busy}
		<Spinner size={size === 'sm' ? '0.875rem' : '1rem'} />
	{:else if Icon}
		<Icon size={size === 'sm' ? 15 : 16} strokeWidth={1.6} aria-hidden="true" />
	{/if}
	{#if children}<span class="text">{@render children()}</span>{/if}
{/snippet}

{#if href !== undefined}
	<a
		{...rest as HTMLAnchorAttributes}
		class={classes}
		href={disabled ? undefined : href}
		aria-disabled={disabled || undefined}
		aria-label={only ? label : rest['aria-label']}
		title={only ? label : rest.title}
	>{@render inner()}</a>
{:else}
	<button
		{...rest as HTMLButtonAttributes}
		{type}
		class={classes}
		disabled={disabled || busy}
		aria-busy={busy || undefined}
		aria-label={only ? label : rest['aria-label']}
		title={only ? label : rest.title}
	>{@render inner()}</button>
{/if}

<style>
	.btn {
		--btn-bg: var(--paper-hi);
		--btn-fg: var(--ink);
		--btn-bd: var(--line-strong);
		--btn-hover-bg: var(--paper);
		--btn-hover-bd: var(--ink-soft);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.45em;
		flex: none;
		block-size: var(--ctl-h);
		padding-inline: var(--ctl-px);
		border: 1px solid var(--btn-bd);
		border-radius: var(--r-ctl);
		background-color: var(--btn-bg);
		color: var(--btn-fg);
		font-size: var(--fs-ui);
		line-height: 1;
		letter-spacing: 0.06em;
		white-space: nowrap;
		text-decoration: none;
		cursor: pointer;
		user-select: none;
		transition:
			background-color var(--t-1) var(--ease-out),
			border-color var(--t-1) var(--ease-out),
			color var(--t-1) var(--ease-out),
			transform var(--t-1) var(--ease-out);
	}
	.btn:hover:not(:disabled, [aria-disabled]) {
		background-color: var(--btn-hover-bg);
		border-color: var(--btn-hover-bd);
	}
	.btn:active:not(:disabled, [aria-disabled]) {
		transform: translateY(1px);
	}
	.btn:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.btn:disabled,
	.btn[aria-disabled] {
		cursor: not-allowed;
		opacity: 0.45;
	}
	.btn.busy {
		cursor: progress;
		opacity: 1;
	}

	.primary {
		--btn-bg: var(--ink);
		--btn-fg: var(--paper-hi);
		--btn-bd: var(--ink);
		--btn-hover-bg: color-mix(in oklab, var(--ink) 84%, var(--ultramarine));
		--btn-hover-bd: var(--btn-hover-bg);
	}
	.ghost {
		--btn-bg: transparent;
		--btn-fg: var(--ink-soft);
		--btn-bd: transparent;
		--btn-hover-bg: var(--hover);
		--btn-hover-bd: transparent;
	}
	.ghost:hover:not(:disabled, [aria-disabled]) {
		color: var(--ink);
	}
	.danger {
		--btn-fg: var(--cinnabar);
		--btn-bd: color-mix(in oklab, var(--cinnabar) 45%, transparent);
		--btn-hover-bg: var(--tint-danger);
		--btn-hover-bd: var(--cinnabar);
	}
	.ghost.danger {
		--btn-bd: transparent;
		--btn-hover-bd: transparent;
	}
	.ghost.danger:hover:not(:disabled, [aria-disabled]) {
		color: var(--cinnabar);
	}
	.primary.danger {
		--btn-bg: var(--cinnabar);
		--btn-fg: var(--paper-hi);
		--btn-bd: var(--cinnabar);
		--btn-hover-bg: color-mix(in oklab, var(--cinnabar) 86%, var(--ink));
		--btn-hover-bd: var(--btn-hover-bg);
	}

	.sm {
		block-size: var(--ctl-h-sm);
		padding-inline: 0.625rem;
		font-size: var(--fs--1);
	}
	.only {
		inline-size: var(--ctl-h);
		padding: 0;
	}
	.only.sm {
		inline-size: var(--ctl-h-sm);
	}
	.text {
		/* 字距加在每个字后面，末字后多出的一截抵掉，视觉上才居中。 */
		margin-inline-end: -0.06em;
	}
</style>
