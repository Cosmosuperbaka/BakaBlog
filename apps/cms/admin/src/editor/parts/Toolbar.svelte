<script module lang="ts">
import type { IconComponent } from './icons.ts';

export interface ToolItem {
	id: string;
	label: string;
	icon: IconComponent;
	/** CodeMirror 写法的快捷键，显示在悬停提示里。 */
	key?: string;
	run: () => void;
	/** 切换类按钮的当前状态；不给就是普通按钮。 */
	pressed?: boolean;
	disabled?: boolean;
	/** 窄的地方也一直显示的文字（只给少数几个按钮）。 */
	text?: string;
	/** 次要按钮：工具条放不下时收进「更多格式」菜单，而不是出现横向滚动。 */
	secondary?: boolean;
	/** 按下去打开的浮层 id（原生 popover），这样点外面关闭与再点开关都不会打架。 */
	popover?: string;
}
export type ToolEntry = ToolItem | 'sep' | 'spring';
</script>

<script lang="ts">
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import { tick } from 'svelte';
	import { keyLabel } from '../shortcuts.ts';

	let { entries: all, label }: { entries: readonly ToolEntry[]; label: string } = $props();

	const uid = $props.id();
	const menuId = `formats-${uid}`;
	// 放不下时次要按钮收进菜单。natural 记的是全部展开时的宽度，只在展开状态下量。
	let collapsed = $state(false);
	let natural = 0;
	let menu: HTMLDivElement | undefined = $state();
	const isTool = (e: ToolEntry): e is ToolItem => typeof e === 'object';
	const hidden = $derived(collapsed ? all.filter(isTool).filter((e) => e.secondary) : []);
	const entries = $derived.by((): readonly ToolEntry[] => {
		if (!hidden.length) return all;
		const kept = all.filter((e) => !isTool(e) || !e.secondary);
		// 菜单按钮排在左半区的末尾，紧挨着弹簧。
		const at = kept.indexOf('spring');
		const trigger: ToolItem = {
			id: 'formats',
			label: '更多格式',
			icon: Ellipsis,
			popover: menuId,
			run: () => {},
		};
		const merged = at < 0 ? [...kept, trigger] : [...kept.slice(0, at), trigger, ...kept.slice(at)];
		// 收走按钮后，连续的或贴边的分隔线也一并去掉。
		return merged.filter(
			(e, i) => e !== 'sep' || (i > 0 && merged[i - 1] !== 'sep' && merged[i + 1] !== 'spring' && i < merged.length - 1),
		);
	});
	const ids = $derived(all.map((e) => (isTool(e) ? e.id : e)).join());
	const items = $derived(entries.filter(isTool));
	let focused = $state(0);
	// 次要按钮收进菜单后 items 变短，记下的位置要收回有效范围，否则没有按钮是 tabindex=0，Tab 会整条跳过工具条。
	const current = $derived(Math.min(focused, Math.max(0, items.length - 1)));
	let bar: HTMLDivElement | undefined = $state();
	let tip = $state<{ text: string; key: string; x: number; y: number; above: boolean } | null>(null);
	let tipTimer: ReturnType<typeof setTimeout> | undefined;
	// 窄屏上工具条横向滚动：哪一头还有没露出来的按钮，就把那一头淡出，让截断看起来是有意的。
	let more = $state({ start: false, end: false });

	function measure() {
		if (!bar) return;
		const start = bar.scrollLeft > 1;
		const end = bar.scrollLeft + bar.clientWidth < bar.scrollWidth - 1;
		if (start !== more.start || end !== more.end) more = { start, end };
	}

	function fit() {
		if (!bar) return;
		if (!collapsed) natural = bar.scrollWidth;
		collapsed = natural > bar.clientWidth + 1;
	}

	$effect(() => {
		if (!bar) return;
		const observer = new ResizeObserver(() => {
			fit();
			measure();
		});
		observer.observe(bar);
		return () => observer.disconnect();
	});

	// 按钮的组成变了（例如窄屏换了预览按钮）：先展开重新量一遍。
	$effect(() => {
		void ids;
		collapsed = false;
		void tick().then(() => {
			fit();
			measure();
		});
	});

	function placeMenu(event: ToggleEvent) {
		if (event.newState !== 'open' || !menu || !bar) return;
		const anchor = bar.querySelector<HTMLElement>('[data-tool="formats"]');
		if (!anchor) return;
		const box = anchor.getBoundingClientRect();
		menu.style.left = `${Math.max(8, Math.min(box.left, window.innerWidth - menu.offsetWidth - 8))}px`;
		menu.style.top = `${box.bottom + 4}px`;
		menu.querySelector<HTMLElement>('button')?.focus();
	}
	function menuKey(event: KeyboardEvent) {
		if (!menu) return;
		const list = [...menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
		const at = list.indexOf(document.activeElement as HTMLButtonElement);
		const go = (i: number) => list[(i + list.length) % list.length]?.focus();
		if (event.key === 'ArrowDown') go(at + 1);
		else if (event.key === 'ArrowUp') go(at - 1);
		else if (event.key === 'Home') go(0);
		else if (event.key === 'End') go(list.length - 1);
		else return;
		event.preventDefault();
	}
	function choose(item: ToolItem) {
		menu?.hidePopover();
		item.run();
	}

	function onscroll() {
		hide();
		measure();
	}

	const indexOf = (item: ToolItem) => items.indexOf(item);

	function buttons() {
		return bar ? [...bar.querySelectorAll<HTMLButtonElement>('button[data-tool]')] : [];
	}

	// 方向键在按钮之间移动，跳过禁用的；Home、End 到两头。
	function onkeydown(event: KeyboardEvent) {
		const list = buttons();
		const at = list.indexOf(document.activeElement as HTMLButtonElement);
		if (at < 0) return;
		const enabled = (i: number) => !list[i]?.disabled;
		let next = at;
		const step = (dir: number) => {
			let i = at;
			for (let n = 0; n < list.length; n++) {
				i = (i + dir + list.length) % list.length;
				if (enabled(i)) return i;
			}
			return at;
		};
		if (event.key === 'ArrowRight') next = step(1);
		else if (event.key === 'ArrowLeft') next = step(-1);
		else if (event.key === 'Home') next = list.findIndex((_, i) => enabled(i));
		else if (event.key === 'End') next = list.findLastIndex((_, i) => enabled(i));
		else return;
		event.preventDefault();
		focused = next;
		list[next]?.focus();
		list[next]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	}

	function show(item: ToolItem, el: HTMLElement, delay: number) {
		clearTimeout(tipTimer);
		tipTimer = setTimeout(() => {
			const r = el.getBoundingClientRect();
			const above = r.bottom + 48 > window.innerHeight;
			tip = {
				text: item.label,
				key: item.key ? keyLabel(item.key) : '',
				x: Math.min(Math.max(r.left + r.width / 2, 72), window.innerWidth - 72),
				y: above ? r.top - 6 : r.bottom + 6,
				above,
			};
		}, delay);
	}
	function hide() {
		clearTimeout(tipTimer);
		tip = null;
	}
</script>

<div
	class="toolbar"
	class:more-start={more.start}
	class:more-end={more.end}
	role="toolbar"
	tabindex="-1"
	aria-label={label}
	bind:this={bar}
	{onkeydown}
	{onscroll}
>
	{#each entries as entry, i (typeof entry === 'object' ? entry.id : `${entry}-${i}`)}
		{#if entry === 'sep'}
			<span class="sep" aria-hidden="true"></span>
		{:else if entry === 'spring'}
			<span class="spring" aria-hidden="true"></span>
		{:else}
			{@const Icon = entry.icon}
			<button
				type="button"
				data-tool={entry.id}
				class:has-text={!!entry.text}
				tabindex={indexOf(entry) === current ? 0 : -1}
				aria-label={entry.label}
				popovertarget={entry.popover}
				aria-haspopup={entry.popover ? 'menu' : undefined}
				aria-keyshortcuts={entry.key ? keyLabel(entry.key, false).replaceAll('Ctrl', 'Control') : undefined}
				aria-pressed={entry.pressed === undefined ? undefined : entry.pressed}
				disabled={entry.disabled}
				onmousedown={(e) => e.preventDefault()}
				onclick={() => {
					focused = indexOf(entry);
					hide();
					entry.run();
				}}
				onpointerenter={(e) => e.pointerType === 'mouse' && show(entry, e.currentTarget, 380)}
				onpointerleave={hide}
				onfocus={(e) => {
					focused = indexOf(entry);
					if (e.currentTarget.matches(':focus-visible')) show(entry, e.currentTarget, 0);
				}}
				onblur={hide}
			>
				<Icon size={17} strokeWidth={1.6} aria-hidden="true" />
				{#if entry.text}<span class="text">{entry.text}</span>{/if}
			</button>
		{/if}
	{/each}
</div>

<div class="formats" id={menuId} popover="auto" role="menu" tabindex="-1" bind:this={menu} ontoggle={placeMenu} onkeydown={menuKey}>
	{#each hidden as item (item.id)}
		{@const Icon = item.icon}
		<button type="button" role="menuitem" disabled={item.disabled} onmousedown={(e) => e.preventDefault()} onclick={() => choose(item)}>
			<Icon size={16} strokeWidth={1.6} aria-hidden="true" />
			<span>{item.label}</span>
			{#if item.key}<kbd>{keyLabel(item.key)}</kbd>{/if}
		</button>
	{/each}
</div>

{#if tip}
	<div class="tip" class:above={tip.above} style:left="{tip.x}px" style:top="{tip.y}px" aria-hidden="true">
		<span>{tip.text}</span>
		{#if tip.key}<kbd>{tip.key}</kbd>{/if}
	</div>
{/if}

<style>
	.toolbar {
		display: flex;
		align-items: center;
		gap: 2px;
		min-inline-size: 0;
		overflow-x: auto;
		overscroll-behavior-x: contain;
		scrollbar-width: none;
		padding: var(--s-1) var(--s-2);
		scroll-padding-inline: var(--s-2);
	}
	.toolbar::-webkit-scrollbar {
		display: none;
	}
	.toolbar.more-start {
		mask-image: linear-gradient(to right, transparent, #000 3rem);
	}
	.toolbar.more-end {
		mask-image: linear-gradient(to left, transparent, #000 3rem);
	}
	.toolbar.more-start.more-end {
		mask-image: linear-gradient(
			to right,
			transparent,
			#000 3rem,
			#000 calc(100% - 3rem),
			transparent
		);
	}
	.sep {
		flex: none;
		inline-size: 1px;
		block-size: 1.25rem;
		margin-inline: var(--s-1);
		background: var(--line);
	}
	.spring {
		flex: 1 0 var(--s-2);
	}
	button {
		flex: none;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--s-1);
		min-inline-size: 2.125rem;
		block-size: 2.125rem;
		padding: 0 var(--s-2);
		border: 1px solid transparent;
		border-radius: var(--r-ctl);
		background: transparent;
		color: var(--ink-soft);
		font: inherit;
		font-size: var(--fs--1);
		cursor: pointer;
		transition:
			background-color var(--t-1) var(--ease-out),
			color var(--t-1) var(--ease-out),
			border-color var(--t-1) var(--ease-out),
			transform var(--t-1) var(--ease-out);
	}
	button:hover:not(:disabled) {
		background: var(--chalk-lo);
		color: var(--ink);
	}
	button:active:not(:disabled) {
		transform: translateY(1px);
		background: color-mix(in oklab, var(--chalk-lo), var(--ink) 6%);
	}
	button:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: -2px;
	}
	button[aria-pressed='true'] {
		color: var(--ink);
		background: var(--chalk-hi);
		border-color: var(--line-strong);
	}
	button:disabled {
		color: var(--ink-faint);
		opacity: 0.55;
		cursor: not-allowed;
	}
	.text {
		white-space: nowrap;
	}
	.formats {
		position: fixed;
		inset: auto;
		margin: 0;
		min-inline-size: 11rem;
		padding: 0.3rem;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-sheet);
		background: var(--chalk-hi);
		box-shadow: var(--shadow-float);
		color: var(--ink);
	}
	.formats:not(:popover-open) {
		display: none;
	}
	.formats button {
		display: flex;
		inline-size: 100%;
		justify-content: flex-start;
		gap: var(--s-2);
		padding: 0 var(--s-2);
		color: var(--ink);
		text-align: start;
	}
	.formats button span {
		flex: 1;
	}
	.formats button:focus-visible,
	.formats button:hover:not(:disabled) {
		background: var(--chalk-lo);
	}
	.tip {
		position: fixed;
		z-index: var(--z-toast);
		translate: -50% 0;
		display: flex;
		align-items: center;
		gap: var(--s-2);
		padding: 0.2rem 0.55rem;
		border: 1px solid var(--line);
		border-radius: var(--r-ctl);
		background: var(--chalk-hi);
		box-shadow: var(--shadow-float);
		color: var(--ink);
		font-size: var(--fs--1);
		white-space: nowrap;
		pointer-events: none;
		animation: tip-in var(--t-1) var(--ease-out);
	}
	.tip.above {
		translate: -50% -100%;
	}
	kbd {
		font-family: var(--f-mono);
		font-size: var(--fs--2);
		color: var(--ink-soft);
	}
	@keyframes tip-in {
		from {
			opacity: 0;
		}
	}
</style>
