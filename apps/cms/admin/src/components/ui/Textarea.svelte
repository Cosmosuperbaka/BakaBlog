<script lang="ts">
import type { HTMLTextareaAttributes } from 'svelte/elements';
import '../../styles/controls.css';
import { useField } from './field.ts';

/** 多行文本。默认随内容长高（rows 是最少几行），不需要时把 autosize 关掉。 */
type Props = {
	value?: string | null | undefined;
	invalid?: boolean | undefined;
	autosize?: boolean | undefined;
	/** 等宽字体：写代码、Markdown 源文这类要对齐的内容。 */
	mono?: boolean | undefined;
	element?: HTMLTextAreaElement | undefined;
} & Omit<HTMLTextareaAttributes, 'value'>;

let {
	value = $bindable(),
	invalid = false,
	autosize = true,
	mono = false,
	rows = 3,
	element = $bindable(),
	disabled = false,
	id,
	class: extra = '',
	...rest
}: Props = $props();

const field = useField();
const bad = $derived(invalid || !!field?.invalid);
</script>

<div class={['ui-box area', bad && 'ui-box--invalid', disabled && 'ui-box--disabled', extra]}>
	<textarea
		{...rest}
		{rows}
		style:--rows={rows}
		{disabled}
		class={['ui-input', autosize && 'auto', mono && 'mono']}
		id={id ?? field?.id}
		aria-describedby={rest['aria-describedby'] ?? field?.describedBy}
		aria-invalid={bad || undefined}
		aria-required={field?.required || undefined}
		bind:value
		bind:this={element}
	></textarea>
</div>

<style>
	.area {
		align-items: stretch;
		padding: 0;
	}
	textarea {
		block-size: auto;
		min-block-size: calc(var(--rows, 3) * 1lh);
		padding: 0.5rem 0.75rem;
		line-height: 1.7;
		resize: vertical;
	}
	/* 支持的浏览器随内容长高，最高到半屏，再多就在框内滚动。 */
	.auto {
		field-sizing: content;
		max-block-size: 50vh;
	}
	.mono {
		font-family: var(--f-mono);
		font-size: 0.875rem;
		line-height: 1.65;
		tab-size: 2;
	}
</style>
