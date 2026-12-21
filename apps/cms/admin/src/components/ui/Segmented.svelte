<script lang="ts" generics="Value extends string | undefined">
import Count from './Count.svelte';
import { glide } from './motion.ts';

/**
 * 分段选择：几个互斥的选项排成一条，常用于列表的状态筛选（全部 / 草稿 / 已发布）。
 * 底层是同名的单选框，左右键切换、Tab 进出都是原生行为。选中即生效，用 onchange 接。
 */
let {
	value = $bindable(),
	options,
	label,
	name,
	size = 'md',
	disabled = false,
	onchange,
}: {
	value?: Value;
	options: { value: Value; label: string; count?: number | null | undefined }[];
	/** 整组的读屏名，例如「按状态筛选」。 */
	label: string;
	name?: string | undefined;
	size?: 'md' | 'sm' | undefined;
	disabled?: boolean | undefined;
	onchange?: ((value: Value) => void) | undefined;
} = $props();

const uid = $props.id();
</script>

<div class={['seg', size]} role="radiogroup" aria-label={label} {@attach glide(`segmented:${uid}`, '::before')}>
	{#each options as option, index (index)}
		<label class={['opt', option.value === value && 'on']}>
			<input
				type="radio"
				name={name ?? `seg-${uid}`}
				{disabled}
				checked={option.value === value}
				onchange={() => {
					value = option.value;
					onchange?.(option.value);
				}}
			/>
			<span>{option.label}</span>
			{#if option.count !== undefined && option.count !== null}<span class="count num"><Count value={option.count} /></span>{/if}
		</label>
	{/each}
</div>

<style>
	.seg {
		display: inline-flex;
		align-items: stretch;
		max-inline-size: 100%;
		overflow-x: auto;
		scrollbar-width: none;
		border: 1px solid var(--ink);
		background-color: var(--paper-hi);
	}
	.opt {
		position: relative;
		isolation: isolate;
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 0.4rem;
		block-size: calc(var(--ctl-h) - 2px);
		padding-inline: 0.875rem;
		color: var(--ink-soft);
		font-size: var(--fs--1);
		letter-spacing: 0.06em;
		white-space: nowrap;
		cursor: pointer;
		transition:
			background-color var(--t-1) var(--ease-rise),
			color var(--t-1) var(--ease-rise);
	}
	.sm .opt {
		block-size: calc(var(--ctl-h-sm) - 2px);
		padding-inline: 0.55rem;
	}
	.opt:hover:not(.on) {
		color: var(--ink);
		background-color: var(--hover);
	}
	.opt + .opt {
		border-inline-start: 1px solid var(--line);
	}
	/* 选中项墨底纸字，与侧栏的当前项一致，换项时同样滑过去。 */
	.on {
		color: var(--paper);
		transition: color var(--t-2) var(--ease-rise);
	}
	.on::before {
		content: "";
		position: absolute;
		inset: 0;
		z-index: -1;
		background-color: var(--ink);
	}
	input {
		position: absolute;
		inset: 0;
		margin: 0;
		opacity: 0;
		cursor: inherit;
	}
	.opt:has(input:focus-visible) {
		outline: 2px solid var(--focus);
		outline-offset: -2px;
	}
	.opt:has(input:disabled) {
		cursor: not-allowed;
		opacity: 0.5;
	}
	.count {
		color: var(--ink-faint);
		font-size: var(--fs--2);
	}
	.on .count {
		color: var(--paper-lo);
	}
</style>
