<script lang="ts">
import X from '@lucide/svelte/icons/x';
import '../../styles/controls.css';
import { useField } from './field.ts';

/**
 * 标签输入：回车、逗号或顿号收下一个标签，退格删掉最后一个，点标签可以拿回来改。
 * 每枚标签带 name="<name>.<序号>"，接口按 tags.2 这样的路径报错时 Feedback 能定位到它。
 */
let {
	value = $bindable([]),
	name = 'tags',
	placeholder = '输入后回车',
	/** 已有的标签，输入时作为候选。 */
	suggestions = [],
	invalid = false,
	disabled = false,
}: {
	value?: string[] | undefined;
	name?: string | undefined;
	placeholder?: string | undefined;
	suggestions?: string[] | undefined;
	invalid?: boolean | undefined;
	disabled?: boolean | undefined;
} = $props();

const field = useField();
const uid = $props.id();
const bad = $derived(invalid || !!field?.invalid);
let draft = $state('');
let input: HTMLInputElement;

function commit(text = draft) {
	const parts = text
		.split(/[,，、\n]/)
		.map((part) => part.trim())
		.filter((part) => part && !value.includes(part));
	for (const part of new Set(parts)) value.push(part);
	draft = '';
}
function keydown(event: KeyboardEvent) {
	if (event.isComposing) return;
	if (event.key === 'Enter' || event.key === ',' || event.key === '，') {
		event.preventDefault();
		commit();
	} else if (event.key === 'Backspace' && !draft && value.length) {
		value.pop();
	}
}
function edit(index: number) {
	commit();
	draft = value[index] ?? '';
	value.splice(index, 1);
	input.focus();
}
</script>

<div class={['ui-box tags', bad && 'ui-box--invalid', disabled && 'ui-box--disabled']}>
	<ul class="chips" aria-label="已添加的标签">
		{#each value as tag, index}
			<li class="chip">
				<button type="button" class="label" name={`${name}.${index}`} {disabled} title="改这个标签" onclick={() => edit(index)}>{tag}</button>
				<button type="button" class="remove" {disabled} aria-label={`去掉标签 ${tag}`} onclick={() => value.splice(index, 1)}>
					<X size={12} strokeWidth={2} aria-hidden="true" />
				</button>
			</li>
		{/each}
	</ul>
	<input
		bind:this={input}
		bind:value={draft}
		class="ui-input"
		{name}
		{disabled}
		id={field?.id}
		aria-describedby={field?.describedBy}
		aria-invalid={bad || undefined}
		placeholder={value.length ? '' : placeholder}
		list={suggestions.length ? `tags-${uid}` : undefined}
		autocomplete="off"
		onkeydown={keydown}
		onblur={() => commit()}
		onpaste={(event) => {
			const text = event.clipboardData?.getData('text') ?? '';
			if (/[,，、\n]/.test(text)) {
				event.preventDefault();
				commit(draft + text);
			}
		}}
	/>
	{#if suggestions.length}
		<datalist id={`tags-${uid}`}>
			{#each suggestions.filter((tag) => !value.includes(tag)) as tag (tag)}<option value={tag}></option>{/each}
		</datalist>
	{/if}
</div>

<style>
	.tags {
		flex-wrap: wrap;
		gap: 0.3rem;
		padding-block: 0.25rem;
	}
	.chips {
		display: contents;
		list-style: none;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		block-size: 1.625rem;
		border: 1px solid color-mix(in oklab, var(--malachite) 35%, transparent);
		border-radius: var(--r-ctl);
		background-color: var(--tint-ok);
		color: var(--malachite);
		font-size: var(--fs--1);
	}
	.chip button {
		display: inline-flex;
		align-items: center;
		block-size: 100%;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		cursor: pointer;
	}
	.chip .label {
		padding-inline: 0.5rem 0.2rem;
		letter-spacing: 0.04em;
	}
	.chip .remove {
		padding-inline: 0.2rem 0.35rem;
		border-radius: 0 var(--r-ctl) var(--r-ctl) 0;
	}
	.remove:hover:not(:disabled) {
		color: var(--cinnabar);
	}
	.chip button:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: -1px;
		border-radius: var(--r-ctl);
	}
	.tags .ui-input {
		flex: 1 0 6rem;
		block-size: 1.75rem;
	}
</style>
