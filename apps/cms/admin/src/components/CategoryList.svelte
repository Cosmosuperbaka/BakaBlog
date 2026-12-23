<script lang="ts">
import { limits } from '@bakablog/contract';
import ArrowDown from '@lucide/svelte/icons/arrow-down';
import ArrowUp from '@lucide/svelte/icons/arrow-up';
import X from '@lucide/svelte/icons/x';
import { tick } from 'svelte';
import { rowKeys } from '../lib/row-keys.ts';
import { move } from '../lib/state.svelte.ts';
import Button from './ui/Button.svelte';
import Input from './ui/Input.svelte';
import { flow, leave } from './ui/motion.ts';

/** 分类的增删、改名与排序。前台按这里的先后列出；改名或去掉仍有文章在用的分类，保存时会被服务端拦下。 */
let { value = $bindable(), errors }: { value: string[]; errors: Record<string, string> } = $props();

const uid = $props.id();
let list = $state<HTMLElement>();
const problems = $derived(
	Object.entries(errors).filter(([key]) => key === 'categories' || key.startsWith('categories.')),
);

const keys = rowKeys();

async function add() {
	value.push('');
	await tick();
	// 刚去掉的那一行可能还在淡出，不算在内。
	[...(list?.querySelectorAll<HTMLInputElement>('li:not([inert]) input') ?? [])].at(-1)?.focus();
}
/** 换位时整行会搬动，焦点跟着那一行走，连续按才能一路移过去；到头了落到反方向的按钮上。 */
async function shift(event: MouseEvent & { currentTarget: HTMLElement }, from: number, to: number) {
	const button = event.currentTarget;
	const row = button.closest('li');
	keys.move(from, to);
	move(value, from, to);
	await tick();
	const target = button.matches(':disabled')
		? row?.querySelector<HTMLElement>('[data-move]:not(:disabled)')
		: button;
	target?.focus();
}
function remove(index: number) {
	keys.remove(index);
	value.splice(index, 1);
}
</script>

<div class="categories" role="group" aria-labelledby={`${uid}-label`}>
	<div class="head">
		<span id={`${uid}-label`}>分类</span>
		<Button size="sm" name="categories" aria-describedby={problems.length ? `${uid}-error` : undefined} disabled={value.length >= limits.categories} onclick={add}>添加分类</Button>
	</div>
	<ol bind:this={list} {@attach flow}>
		{#each value as name, index (keys.at(index))}
			<li out:leave>
				<span class="latin no">{index + 1}</span>
				<Input name={`categories.${index}`} aria-label={`第 ${index + 1} 个分类`} invalid={!!errors[`categories.${index}`]} aria-describedby={problems.length ? `${uid}-error` : undefined} bind:value={value[index]} />
				<Button variant="ghost" size="sm" icon={ArrowUp} label={`上移「${name}」`} disabled={index === 0} data-move onclick={(event: MouseEvent & { currentTarget: HTMLElement }) => shift(event, index, index - 1)} />
				<Button variant="ghost" size="sm" icon={ArrowDown} label={`下移「${name}」`} disabled={index === value.length - 1} data-move onclick={(event: MouseEvent & { currentTarget: HTMLElement }) => shift(event, index, index + 1)} />
				<Button variant="ghost" size="sm" icon={X} label={`去掉「${name}」`} disabled={value.length === 1} onclick={() => remove(index)} />
			</li>
		{/each}
	</ol>
	{#if problems.length}
		<p class="error appear" id={`${uid}-error`} role="alert">{problems.map(([, message]) => message).join('；')}</p>
	{:else}
		<p class="hint">前台首页与文章页按这个顺序列出。还有文章在用的分类不能改名或去掉，先把那些文章换到别的分类。</p>
	{/if}
</div>

<style>
	.categories {
		display: grid;
		gap: var(--s-3);
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-family: var(--f-bold);
		font-weight: 700;
		font-size: var(--fs--1);
	}
	ol {
		display: grid;
		gap: var(--s-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		display: grid;
		grid-template-columns: 1.5rem minmax(0, 20rem) auto auto auto;
		justify-content: start;
		align-items: center;
		gap: var(--s-1);
	}
	.no {
		color: var(--ink-soft);
	}
	.hint,
	.error {
		color: var(--ink-soft);
		font-size: var(--fs--2);
	}
	.error {
		color: var(--red);
	}
</style>
