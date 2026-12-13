<script lang="ts">
import type { Snippet } from 'svelte';
import type { HTMLInputAttributes } from 'svelte/elements';

/**
 * 复选框：原生 input 换外观，键盘与表单行为不变。
 * 没有 children 时是表格选择列那种单独的小框，这时必须给 aria-label。
 */
type Props = {
	checked?: boolean | undefined;
	indeterminate?: boolean | undefined;
	/** 标签下方的一行说明。 */
	hint?: string | undefined;
	children?: Snippet | undefined;
} & Omit<HTMLInputAttributes, 'type' | 'checked' | 'children'>;

let {
	checked = $bindable(false),
	indeterminate = false,
	hint,
	disabled = false,
	children,
	class: extra = '',
	...rest
}: Props = $props();
</script>

<label class={['check', disabled && 'disabled', !children && 'bare', extra]}>
	<input {...rest} type="checkbox" {disabled} bind:checked {indeterminate} />
	{#if children}
		<span class="text">
			<span>{@render children()}</span>
			{#if hint}<span class="hint">{hint}</span>{/if}
		</span>
	{/if}
</label>

<style>
	.check {
		display: inline-flex;
		align-items: flex-start;
		gap: 0.55rem;
		cursor: pointer;
		line-height: 1.5;
	}
	.bare {
		align-items: center;
	}
	.disabled {
		cursor: not-allowed;
		color: var(--ink-soft);
	}
	input {
		appearance: none;
		position: relative;
		flex: none;
		inline-size: 1.05rem;
		block-size: 1.05rem;
		margin: 0.2em 0 0;
		border: 1px solid var(--line-strong);
		border-radius: 3px;
		background-color: var(--paper-hi);
		cursor: inherit;
		transition:
			background-color var(--t-1) var(--ease-out),
			border-color var(--t-1) var(--ease-out);
	}
	.bare input {
		margin: 0;
	}
	input:hover:not(:disabled) {
		border-color: var(--ink-soft);
	}
	input:checked,
	input:indeterminate {
		border-color: var(--ink);
		background-color: var(--ink);
	}
	/* 勾与横线都用边框画，不用图片：CSP 不放行 data 地址。 */
	input::after {
		content: "";
		position: absolute;
		inset-block-start: 45%;
		inset-inline-start: 50%;
		inline-size: 0.3rem;
		block-size: 0.55rem;
		border: solid var(--paper-hi);
		border-width: 0 1.6px 1.6px 0;
		transform: translate(-50%, -50%) rotate(45deg) scale(0.4);
		opacity: 0;
		transition:
			transform var(--t-2) var(--ease-settle),
			opacity var(--t-1) var(--ease-out);
	}
	input:checked::after {
		opacity: 1;
		transform: translate(-50%, -50%) rotate(45deg) scale(1);
	}
	input:indeterminate::after {
		inset-block-start: 50%;
		inline-size: 0.55rem;
		block-size: 0;
		border-width: 0 0 1.6px;
		opacity: 1;
		transform: translate(-50%, -50%);
	}
	input:disabled {
		opacity: 0.5;
	}
	input:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.text {
		display: grid;
		gap: 0.1rem;
	}
	.hint {
		color: var(--ink-soft);
		font-family: var(--f-kai);
		font-weight: var(--w-kai);
		font-size: var(--fs--1);
	}
</style>
