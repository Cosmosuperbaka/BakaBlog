<script lang="ts">
import type { Snippet } from 'svelte';
import type { HTMLInputAttributes } from 'svelte/elements';

/**
 * 开关：立即生效的设置用它（例如「自动部署」）；要和别的字段一起保存的勾选用 Checkbox。
 * 底层是 role="switch" 的原生复选框，空格切换、表单提交都照常。
 */
type Props = {
	checked?: boolean | undefined;
	hint?: string | undefined;
	children?: Snippet | undefined;
} & Omit<HTMLInputAttributes, 'type' | 'checked' | 'children'>;

let {
	checked = $bindable(false),
	hint,
	disabled = false,
	children,
	class: extra = '',
	...rest
}: Props = $props();
</script>

<label class={['switch', disabled && 'disabled', extra]}>
	<input {...rest} type="checkbox" role="switch" {disabled} bind:checked />
	<span class="track" aria-hidden="true"><span class="thumb"></span></span>
	{#if children}
		<span class="text">
			<span>{@render children()}</span>
			{#if hint}<span class="hint">{hint}</span>{/if}
		</span>
	{/if}
</label>

<style>
	.switch {
		position: relative;
		display: inline-flex;
		align-items: flex-start;
		gap: 0.65rem;
		cursor: pointer;
		line-height: 1.5;
	}
	.disabled {
		cursor: not-allowed;
		color: var(--ink-soft);
	}
	/* 真正的复选框盖在轨道上、完全透明：点击、焦点、读屏都落在它身上。 */
	input {
		position: absolute;
		inset-block-start: 0;
		inset-inline-start: 0;
		inline-size: 2.25rem;
		block-size: 1.5em;
		margin: 0;
		opacity: 0;
		cursor: inherit;
	}
	.track {
		position: relative;
		flex: none;
		inline-size: 2.25rem;
		block-size: 1.25rem;
		margin-block-start: 0.125em;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-round);
		background-color: var(--paper-lo);
		transition:
			background-color var(--t-2) var(--ease-out),
			border-color var(--t-2) var(--ease-out);
	}
	.thumb {
		position: absolute;
		inset-block-start: 50%;
		inset-inline-start: 0.125rem;
		inline-size: 0.875rem;
		block-size: 0.875rem;
		border-radius: 50%;
		background-color: var(--ink-soft);
		transform: translateY(-50%);
		transition:
			transform var(--t-2) var(--ease-settle),
			background-color var(--t-2) var(--ease-out);
	}
	input:hover:not(:disabled) + .track {
		border-color: var(--ink-soft);
	}
	input:checked + .track {
		border-color: var(--malachite);
		background-color: var(--malachite);
	}
	input:checked + .track .thumb {
		background-color: var(--paper-hi);
		transform: translate(1rem, -50%);
	}
	input:disabled + .track {
		opacity: 0.5;
	}
	input:focus-visible + .track {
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
