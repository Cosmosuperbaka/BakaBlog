<script lang="ts">
import { scale } from 'svelte/transition';

let { value = $bindable([]), suggestions = [] }: { value: string[]; suggestions?: string[] } =
	$props();
let text = $state('');

function add() {
	const tag = text.trim();
	text = '';
	if (tag && !value.includes(tag) && value.length < 12) value = [...value, tag];
}
function onKey(event: KeyboardEvent) {
	if (event.isComposing) return;
	if (event.key === 'Enter' || event.key === ',' || event.key === '，') {
		event.preventDefault();
		add();
	} else if (event.key === 'Backspace' && !text && value.length) value = value.slice(0, -1);
}
const unused = $derived(suggestions.filter((tag) => !value.includes(tag)));
</script>

<div class="tags input">
	{#each value as tag (tag)}
		<span class="chip" transition:scale={{ duration: 180, start: 0.8 }}>
			{tag}
			<button type="button" aria-label="移除标签 {tag}" onclick={() => (value = value.filter((t) => t !== tag))}>×</button>
		</span>
	{/each}
	<input
		bind:value={text}
		onkeydown={onKey}
		onblur={add}
		list="tag-suggestions"
		maxlength="24"
		placeholder={value.length ? '' : '回车添加'}
		aria-label="添加标签"
	/>
	<datalist id="tag-suggestions">
		{#each unused as tag}<option value={tag}></option>{/each}
	</datalist>
</div>

<style>
	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		padding: 0.35rem 0.5rem;
		cursor: text;
	}
	.tags:focus-within {
		border-color: var(--ink);
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--ink) 12%, transparent);
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.3em;
		padding: 0 0.3em 0 0.6em;
		border: 1px solid var(--rule);
		border-radius: 999px;
		background: var(--paper);
		font-size: var(--step--1);
		line-height: 1.8;
	}
	.chip button {
		color: var(--ink-soft);
		width: 1.2em;
		border-radius: 50%;
	}
	.chip button:hover {
		color: var(--life);
	}
	input {
		flex: 1;
		min-width: 5rem;
		border: 0;
		outline: 0;
		background: none;
		padding: 0.1rem 0.2rem;
	}
</style>
