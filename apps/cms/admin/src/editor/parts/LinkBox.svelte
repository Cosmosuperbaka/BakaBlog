<script lang="ts">
import { fade } from 'svelte/transition';
import Button from '../../components/ui/Button.svelte';
import { ms } from '../../components/ui/motion.ts';
import type { LinkRequest } from '../types.ts';

/** 填链接地址的小框，贴着所选的文字出现。Esc 或点到别处就收起，不改动正文。 */
let { request, onclose }: { request: LinkRequest; onclose: () => void } = $props();

// 每次打开都是新的一份请求，只在创建时取初值。
// svelte-ignore state_referenced_locally
let href = $state(request.href);
let text = $state('');
const left = $derived(Math.max(8, Math.min(request.coords.left, window.innerWidth - 336)));
const above = $derived(request.coords.bottom + 220 > window.innerHeight);

/** 省掉协议的网址补上 https；站内路径、锚点与邮箱照原样。 */
function complete(value: string) {
	const url = value.trim();
	return /^[\w-]+(\.[\w-]+)+([/?#]|$)/.test(url) ? `https://${url}` : url;
}
function submit(event: SubmitEvent) {
	event.preventDefault();
	event.stopPropagation();
	request.apply(complete(href), text.trim());
	onclose();
}
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<form
	class="link"
	class:above
	style:left="{left}px"
	style:top="{above ? request.coords.top - 8 : request.coords.bottom + 8}px"
	aria-label="链接"
	onsubmit={submit}
	onkeydown={(event) => {
		if (event.key !== 'Escape') return;
		event.stopPropagation();
		onclose();
	}}
	onfocusout={(event) => {
		if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) onclose();
	}}
	out:fade|global={{ duration: ms('--t-1') }}
>
	{#if request.needsText}
		<label>文字<input class="field" bind:value={text} placeholder="不填就显示地址" autocomplete="off" /></label>
	{/if}
	<!-- 打开时焦点还在正文里，autofocus 不会去抢，要自己放进来；焦点在框里，Esc 与点到别处才收得起来。 -->
	<label>地址<input class="field mono" bind:value={href} placeholder="https:// 或 /posts/…" autocomplete="off" spellcheck="false" required {@attach (input) => input.focus()} /></label>
	<div class="row">
		{#if request.href}
			<Button size="sm" variant="ghost" danger onclick={() => { request.apply('', ''); onclose(); }}>去掉链接</Button>
		{/if}
		<Button size="sm" variant="ghost" onclick={onclose}>取消</Button>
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
		inline-size: min(20rem, calc(100vw - 1rem));
		padding: 1rem;
		border: 1px solid var(--ink);
		background: var(--paper);
		box-shadow: 6px 6px 0 var(--paper-lo);
		animation: ui-rise var(--t-2) var(--ease-rise);
	}
	.above {
		translate: 0 -100%;
	}
	label {
		display: grid;
		gap: 0.25rem;
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	.field {
		box-sizing: border-box;
		inline-size: 100%;
		block-size: 2.5rem;
		padding-inline: 0.625rem;
		border: 1px solid var(--ink);
		color: var(--ink);
		font: inherit;
		background: var(--paper-hi);
	}
	.mono {
		font-family: var(--f-mono);
	}
	.field:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 1px;
	}
	.row {
		display: flex;
		justify-content: flex-end;
		gap: 0.25rem;
	}
</style>
