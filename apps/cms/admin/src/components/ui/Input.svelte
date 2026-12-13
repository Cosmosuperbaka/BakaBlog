<script lang="ts">
import type { LucideIcon } from '@lucide/svelte';
import type { Snippet } from 'svelte';
import type { HTMLInputAttributes } from 'svelte/elements';
import '../../styles/controls.css';
import { useField } from './field.ts';

/**
 * 单行文本框。放在 Field 里时自动取得 id 与说明、错误的关联；
 * name 写成接口字段路径（例如 photos.0.alt），Feedback 才能按错误定位到它。
 */
type Props = {
	value?: string | number | null | undefined;
	size?: 'md' | 'sm' | undefined;
	/** 不在 Field 里时自己标出错误态。 */
	invalid?: boolean | undefined;
	/** 前置图标，例如搜索。 */
	icon?: LucideIcon | undefined;
	/** 后缀，例如单位或一个仅图标按钮。 */
	suffix?: Snippet | undefined;
	/** 拿到 input 元素，用于聚焦。 */
	element?: HTMLInputElement | undefined;
} & Omit<HTMLInputAttributes, 'value' | 'size'>;

let {
	value = $bindable(),
	size = 'md',
	invalid = false,
	icon: Icon,
	suffix,
	element = $bindable(),
	type = 'text',
	disabled = false,
	id,
	class: extra = '',
	...rest
}: Props = $props();

const field = useField();
const bad = $derived(invalid || !!field?.invalid);
</script>

<div class={['ui-box', size === 'sm' && 'ui-box--sm', bad && 'ui-box--invalid', disabled && 'ui-box--disabled', extra]}>
	{#if Icon}<span class="ui-affix"><Icon size={16} strokeWidth={1.6} aria-hidden="true" /></span>{/if}
	<input
		{...rest}
		{type}
		{disabled}
		class="ui-input"
		id={id ?? field?.id}
		aria-describedby={rest['aria-describedby'] ?? field?.describedBy}
		aria-invalid={bad || undefined}
		aria-required={field?.required || undefined}
		bind:value
		bind:this={element}
	/>
	{#if suffix}<span class="ui-affix">{@render suffix()}</span>{/if}
</div>
