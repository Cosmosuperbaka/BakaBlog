<script lang="ts" generics="Value extends string | undefined">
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

<div class={['seg', size]} role="radiogroup" aria-label={label}>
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
			{#if option.count !== undefined && option.count !== null}<span class="count num">{option.count}</span>{/if}
		</label>
	{/each}
</div>

<style>
	.seg {
		display: inline-flex;
		align-items: stretch;
		gap: 2px;
		padding: 2px;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-ctl);
		background-color: var(--paper-lo);
	}
	.opt {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		block-size: calc(var(--ctl-h) - 6px);
		padding-inline: 0.75rem;
		border-radius: 3px;
		color: var(--ink-soft);
		font-size: var(--fs--1);
		letter-spacing: 0.06em;
		white-space: nowrap;
		cursor: pointer;
		transition:
			background-color var(--t-1) var(--ease-out),
			color var(--t-1) var(--ease-out);
	}
	.sm .opt {
		block-size: calc(var(--ctl-h-sm) - 6px);
		padding-inline: 0.55rem;
	}
	.opt:hover:not(.on) {
		color: var(--ink);
		background-color: var(--hover);
	}
	.on {
		background-color: var(--paper-hi);
		color: var(--ink);
		box-shadow:
			0 0 0 1px var(--line),
			0 1px 2px light-dark(rgb(70 48 10 / 0.12), rgb(0 0 0 / 0.4));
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
		outline-offset: 1px;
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
		color: var(--ink-soft);
	}
</style>
