<script module lang="ts">
export interface Option<V> {
	value: V;
	label: string;
	disabled?: boolean | undefined;
}
</script>

<script lang="ts" generics="Value extends string | number | undefined | null">
import ChevronDown from '@lucide/svelte/icons/chevron-down';
import type { Snippet } from 'svelte';
import type { HTMLSelectAttributes } from 'svelte/elements';
import '../../styles/controls.css';
import { useField } from './field.ts';

/**
 * 原生下拉选择，换上与文本框一致的外观。选项用 options 给出；
 * 需要分组等特殊写法时不给 options，直接把 <option> 写进去。
 */
type Props = {
	value?: Value | undefined;
	options?: Option<Value>[] | undefined;
	/** 给出时在最前面加一项「未选择」，值为 undefined。 */
	placeholder?: string | undefined;
	size?: 'md' | 'sm' | undefined;
	invalid?: boolean | undefined;
	children?: Snippet | undefined;
} & Omit<HTMLSelectAttributes, 'value' | 'size' | 'children'>;

let {
	value = $bindable(),
	options,
	placeholder,
	size = 'md',
	invalid = false,
	disabled = false,
	id,
	children,
	class: extra = '',
	...rest
}: Props = $props();

const field = useField();
const bad = $derived(invalid || !!field?.invalid);
</script>

<div class={['ui-box pick', size === 'sm' && 'ui-box--sm', bad && 'ui-box--invalid', disabled && 'ui-box--disabled', extra]}>
	<select
		{...rest}
		{disabled}
		class="ui-input"
		id={id ?? field?.id}
		aria-describedby={rest['aria-describedby'] ?? field?.describedBy}
		aria-invalid={bad || undefined}
		aria-required={field?.required || undefined}
		bind:value
	>
		{#if placeholder !== undefined}<option value={undefined}>{placeholder}</option>{/if}
		{#if options}
			{#each options as option (option.value)}
				<option value={option.value} disabled={option.disabled}>{option.label}</option>
			{/each}
		{:else}
			{@render children?.()}
		{/if}
	</select>
	<span class="chevron" aria-hidden="true"><ChevronDown size={16} strokeWidth={1.6} /></span>
</div>

<style>
	.pick {
		padding: 0;
	}
	select {
		appearance: none;
		inline-size: 100%;
		padding-inline: 0.75rem 2.25rem;
		cursor: pointer;
	}
	.ui-box--sm select {
		padding-inline: 0.5rem 1.75rem;
	}
	select:disabled {
		cursor: not-allowed;
	}
	/* 下拉列表本身由系统画，至少让底色与字色跟着昼夜走。 */
	select :global(option) {
		background-color: var(--paper-hi);
		color: var(--ink);
	}
	.chevron {
		position: absolute;
		inset-inline-end: 0.625rem;
		display: inline-flex;
		color: var(--ink-soft);
		pointer-events: none;
	}
	.ui-box--sm .chevron {
		inset-inline-end: 0.4rem;
	}
</style>
