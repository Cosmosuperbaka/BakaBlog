<script lang="ts">
import CircleAlert from '@lucide/svelte/icons/circle-alert';
import type { Snippet } from 'svelte';
import { provideField } from './field.ts';
import { fold } from './motion.ts';

/**
 * 一个字段：标签、控件、说明与错误。错误优先于说明显示，二者都由控件的 aria-describedby 读出。
 * 控件（Input、Textarea、Select、TagsInput）放在里面就自动关联。
 */
let {
	label,
	hint,
	error,
	required = false,
	id,
	/** 标签右侧的小字，例如字数。 */
	aside,
	/** inline：标签在左、控件在右，用于设置页这类长表单。 */
	layout = 'stack',
	children,
}: {
	label: string;
	hint?: string | undefined;
	error?: string | undefined;
	required?: boolean | undefined;
	id?: string | undefined;
	aside?: Snippet | undefined;
	layout?: 'stack' | 'inline' | undefined;
	children: Snippet;
} = $props();

const uid = $props.id();
const control = $derived(id ?? `field-${uid}`);
const note = $derived(error ? `${control}-error` : hint ? `${control}-hint` : undefined);
provideField({
	get id() {
		return control;
	},
	get describedBy() {
		return note;
	},
	get invalid() {
		return !!error;
	},
	get required() {
		return required;
	},
});
</script>

<div class={['field', layout, error && 'invalid']}>
	<div class="head">
		<label for={control}>{label}</label>
		{#if required}<span class="req" aria-hidden="true">必填</span>{/if}
		{#if aside}<span class="aside">{@render aside()}</span>{/if}
	</div>
	<div class="body">
		{@render children()}
		{#if error}
			<!-- 原来有说明时错误顶替它的位置，高度不动；没有说明才推开一行。 -->
			<p class="note error" id={`${control}-error`} transition:fold={{ still: !!hint }}>
				<CircleAlert size={14} strokeWidth={1.8} aria-hidden="true" />{error}
			</p>
		{:else if hint}
			<p class="note" id={`${control}-hint`}>{hint}</p>
		{/if}
	</div>
</div>

<style>
	.field {
		display: grid;
		/* 同一行里别的字段更高时（例如带着错误），这里的格子不被拉高。 */
		align-content: start;
		gap: 0.4rem;
		min-inline-size: 0;
	}
	.inline {
		grid-template-columns: minmax(7rem, 11rem) minmax(0, 1fr);
		column-gap: var(--s-5);
		align-items: start;
	}
	.inline .head {
		min-block-size: var(--ctl-h);
	}
	.head {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-inline-size: 0;
	}
	/* 字段名与表头同一种写法：小号、加粗、拉开字距、淡墨。 */
	label {
		color: var(--ink-soft);
		font-family: var(--f-bold);
		font-weight: 700;
		font-size: var(--fs--2);
		letter-spacing: 0.15em;
	}
	.req {
		color: var(--red);
		font-family: var(--f-serif);
		font-size: var(--fs--2);
		letter-spacing: 0.08em;
	}
	.aside {
		margin-inline-start: auto;
		color: var(--ink-soft);
		font-size: var(--fs--2);
		font-variant-numeric: tabular-nums;
	}
	.body {
		display: grid;
		gap: 0.35rem;
		min-inline-size: 0;
	}
	.note {
		color: var(--ink-soft);
		font-family: var(--f-serif);
		font-weight: 400;
		font-size: var(--fs--1);
		line-height: 1.55;
	}
	.error {
		display: flex;
		align-items: flex-start;
		gap: 0.35rem;
		color: var(--red);
		animation: ui-appear var(--t-2) var(--ease-rise);
	}
	.error :global(svg) {
		flex: none;
		margin-block-start: 0.2em;
	}
	@media (width < 40rem) {
		.inline {
			grid-template-columns: minmax(0, 1fr);
		}
		.inline .head {
			min-block-size: 0;
		}
	}
</style>
