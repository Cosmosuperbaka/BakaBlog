<script lang="ts">
import { onMount } from 'svelte';
import { fade } from 'svelte/transition';
import Button from '../../components/ui/Button.svelte';
import Field from '../../components/ui/Field.svelte';
import Input from '../../components/ui/Input.svelte';
import { ms } from '../../components/ui/motion.ts';
import { completeLink, linkProblem, linkTarget } from '../link.ts';
import type { LinkRequest } from '../types.ts';
import { float } from './float.ts';

/** 填链接地址的小框，贴着所选的文字。Esc 或点到别处就收起，不改动正文。 */
let {
	request,
	readerOrigin,
	onclose,
}: {
	request: LinkRequest;
	readerOrigin: string | null;
	/** back 表示把焦点还给正文；点到别处收起的不抢。 */
	onclose: (back: boolean) => void;
} = $props();

// 每次打开都是新的一份请求，只在创建时取初值。
// svelte-ignore state_referenced_locally
let href = $state(request.href);
let text = $state('');
let problem = $state<string>();
let address = $state<HTMLInputElement>();
const url = $derived(completeLink(href));
const target = $derived(linkProblem(url) ? null : linkTarget(url, readerOrigin));

// 打开时焦点还在正文里，autofocus 不会去抢，要自己放进来；焦点在框里，Esc 与点到别处才收得起来。
onMount(() => address?.focus());

function apply(value: string) {
	request.apply(value, text.trim());
	onclose(true);
}
function submit(event: SubmitEvent) {
	event.preventDefault();
	event.stopPropagation();
	// 原来有链接，把地址清空就是去掉它。
	problem = !url && request.href ? undefined : (linkProblem(url) ?? undefined);
	if (problem) address?.focus();
	else apply(url);
}
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<form
	class="link"
	aria-label="链接"
	novalidate
	onsubmit={submit}
	onkeydown={(event) => {
		if (event.key !== 'Escape') return;
		event.stopPropagation();
		onclose(true);
	}}
	onfocusout={(event) => {
		if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) onclose(false);
	}}
	out:fade|global={{ duration: ms('--t-1') }}
	{@attach float(() => request.at(), 8)}
>
	{#if request.needsText}
		<Field label="文字"><Input bind:value={text} placeholder="不填就显示地址" autocomplete="off" /></Field>
	{/if}
	<Field label="地址" error={problem}>
		<Input
			bind:value={href}
			bind:element={address}
			oninput={() => (problem = undefined)}
			placeholder="https:// 或 /posts/…"
			inputmode="url"
			autocomplete="off"
			autocapitalize="off"
			spellcheck="false"
		/>
	</Field>
	<div class="row">
		{#if target}
			<Button size="sm" variant="ghost" href={target} target="_blank" rel="noopener noreferrer">打开 ↗</Button>
		{/if}
		{#if request.href}
			<Button size="sm" variant="ghost" danger onclick={() => apply('')}>去掉链接</Button>
		{/if}
		<Button size="sm" variant="ghost" onclick={() => onclose(true)}>取消</Button>
		<Button size="sm" type="submit">确定</Button>
	</div>
</form>

<style>
	.link {
		position: fixed;
		z-index: var(--z-float);
		display: grid;
		gap: 0.75rem;
		box-sizing: border-box;
		inline-size: min(21rem, calc(100vw - 1rem));
		padding: 1rem;
		border: 1px solid var(--ink);
		background: var(--paper);
		animation: ui-rise var(--t-2) var(--ease-rise);
	}
	.row {
		display: flex;
		justify-content: flex-end;
		gap: 0.25rem;
	}
</style>
