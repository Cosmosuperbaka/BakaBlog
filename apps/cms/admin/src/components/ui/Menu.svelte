<script module lang="ts">
import type { LucideIcon } from '@lucide/svelte';

export type MenuItem =
	| {
			label: string;
			icon?: LucideIcon | undefined;
			danger?: boolean | undefined;
			disabled?: boolean | undefined;
			/** 给出 href 时是链接，否则按下调用 onselect。 */
			href?: string | undefined;
			onselect?: (() => void) | undefined;
	  }
	| 'separator';
</script>

<script lang="ts">
import Ellipsis from '@lucide/svelte/icons/ellipsis';
import Button from './Button.svelte';

/**
 * 下拉菜单：一个按钮，按下弹出一列动作。浮层用原生 popover，点外面、按 Esc 或滚动页面时关闭；
 * 打开后焦点在第一项，上下键、Home、End 移动，Tab 关闭。
 * 不给 label 时是一颗「更多」的仅图标按钮，此时 title 作读屏名。
 */
let {
	items,
	label,
	title = '更多操作',
	icon,
	variant = 'ghost',
	size = 'sm',
	align = 'end',
	disabled = false,
}: {
	items: MenuItem[];
	label?: string | undefined;
	title?: string | undefined;
	icon?: LucideIcon | undefined;
	variant?: 'primary' | 'secondary' | 'ghost' | undefined;
	size?: 'md' | 'sm' | undefined;
	align?: 'start' | 'end' | undefined;
	disabled?: boolean | undefined;
} = $props();

const uid = $props.id();
let anchor: HTMLSpanElement;
let menu: HTMLDivElement;
let open = $state(false);

function place() {
	const box = anchor.getBoundingClientRect();
	const width = menu.offsetWidth;
	const height = menu.offsetHeight;
	const left = align === 'end' ? box.right - width : box.left;
	const below = box.bottom + 4 + height <= window.innerHeight;
	menu.style.left = `${Math.max(8, Math.min(left, window.innerWidth - width - 8))}px`;
	menu.style.top = `${below ? box.bottom + 4 : Math.max(8, box.top - 4 - height)}px`;
}
function entries() {
	return [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')];
}
function toggle(event: ToggleEvent) {
	open = event.newState === 'open';
	if (!open) return;
	place();
	entries()[0]?.focus();
}
// 菜单钉在按钮旁边，页面一滚就会对着别的行，所以滚动与改窗口大小时收起。菜单自己里面的滚动不算。
$effect(() => {
	if (!open) return;
	const hide = ({ target }: Event) => {
		if (!(target instanceof Node && menu.contains(target))) menu.hidePopover();
	};
	const stop = new AbortController();
	window.addEventListener('scroll', hide, { capture: true, passive: true, signal: stop.signal });
	window.addEventListener('resize', hide, { signal: stop.signal });
	return () => stop.abort();
});
function keydown(event: KeyboardEvent) {
	const list = entries();
	const at = list.indexOf(document.activeElement as HTMLElement);
	const go = (index: number) => list[(index + list.length) % list.length]?.focus();
	if (event.key === 'ArrowDown') go(at + 1);
	else if (event.key === 'ArrowUp') go(at - 1);
	else if (event.key === 'Home') go(0);
	else if (event.key === 'End') go(list.length - 1);
	else if (event.key === 'Tab') menu.hidePopover();
	else return;
	event.preventDefault();
}
function choose(item: Exclude<MenuItem, 'separator'>) {
	if (item.disabled) return;
	menu.hidePopover();
	anchor.querySelector('button')?.focus();
	item.onselect?.();
}
</script>

<span class="anchor" bind:this={anchor}>
	{#if label}
		<Button {variant} {size} {disabled} {icon} popovertarget={`menu-${uid}`} aria-haspopup="menu" aria-expanded={open}>{label}</Button>
	{:else}
		<Button
			{variant}
			{size}
			{disabled}
			icon={icon ?? Ellipsis}
			label={title}
			popovertarget={`menu-${uid}`}
			aria-haspopup="menu"
			aria-expanded={open}
		/>
	{/if}
</span>
<div class="menu" id={`menu-${uid}`} bind:this={menu} popover="auto" role="menu" tabindex="-1" ontoggle={toggle} onkeydown={keydown}>
	{#each items as item, index (index)}
		{#if item === 'separator'}
			<hr />
		{:else if item.href && !item.disabled}
			<a class={['item', item.danger && 'danger']} role="menuitem" href={item.href} tabindex="-1" onclick={() => menu.hidePopover()}>
				{#if item.icon}<item.icon size={15} strokeWidth={1.6} aria-hidden="true" />{/if}{item.label}
			</a>
		{:else}
			<button type="button" class={['item', item.danger && 'danger']} role="menuitem" tabindex="-1" aria-disabled={item.disabled || undefined} onclick={() => choose(item)}>
				{#if item.icon}<item.icon size={15} strokeWidth={1.6} aria-hidden="true" />{/if}{item.label}
			</button>
		{/if}
	{/each}
</div>

<style>
	.anchor {
		display: inline-flex;
	}
	.menu {
		position: fixed;
		inset: auto;
		margin: 0;
		min-inline-size: 10rem;
		max-inline-size: 18rem;
		padding: 0.3rem;
		border: 1px solid var(--ink);
		background-color: var(--paper-hi);
		color: var(--ink);
		opacity: 0;
		transform: translateY(-4px);
		transition:
			opacity var(--t-1) var(--ease-rise),
			transform var(--t-1) var(--ease-rise),
			overlay var(--t-1) allow-discrete,
			display var(--t-1) allow-discrete;
	}
	.menu:popover-open {
		opacity: 1;
		transform: none;
	}
	@starting-style {
		.menu:popover-open {
			opacity: 0;
			transform: translateY(-4px);
		}
	}
	.item {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		inline-size: 100%;
		min-block-size: 2rem;
		padding: 0.3rem 0.6rem;
		border: 0;
		background: none;
		color: inherit;
		font-size: var(--fs--1);
		text-align: start;
		text-decoration: none;
		cursor: pointer;
	}
	.item :global(svg) {
		flex: none;
		color: var(--ink-soft);
	}
	.item:hover,
	.item:focus-visible {
		background-color: var(--hover);
		outline: 0;
	}
	.item:focus-visible {
		box-shadow: inset 0 0 0 1.5px var(--focus);
	}
	.danger,
	.danger :global(svg) {
		color: var(--red);
	}
	.danger:hover {
		background-color: var(--red-wash);
	}
	.item[aria-disabled="true"] {
		color: var(--ink-faint);
		cursor: not-allowed;
	}
	.item[aria-disabled="true"]:hover {
		background: none;
	}
	hr {
		margin: 0.3rem 0.4rem;
		border: 0;
		border-block-start: 1px solid var(--line);
	}
</style>
