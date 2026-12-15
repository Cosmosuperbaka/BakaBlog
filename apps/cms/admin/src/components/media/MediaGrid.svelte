<script lang="ts">
import type { Media } from '@bakablog/contract';
import Check from '@lucide/svelte/icons/check';

/**
 * 缩略图网格：每张一个按钮，按下即选中。方向键在格子之间移动，回车或空格选中。
 * 媒体库页与选择器共用；选择器里双击等于「使用这张」。
 * 多选时传 order（按选中先后排的 ID），选中的格子上显示序号；locked 时没选中的格子不能再选。
 */
let {
	items,
	selected = null,
	order,
	locked = false,
	busy = false,
	label,
	onselect,
	onpick,
}: {
	items: readonly Media[];
	selected?: string | null | undefined;
	order?: readonly string[] | undefined;
	locked?: boolean | undefined;
	busy?: boolean | undefined;
	label: string;
	onselect: (item: Media) => void;
	onpick?: ((item: Media) => void) | undefined;
} = $props();

let grid: HTMLUListElement;

function onkeydown(event: KeyboardEvent) {
	const cells = [...grid.querySelectorAll<HTMLButtonElement>('button.cell')];
	const index = cells.indexOf(document.activeElement as HTMLButtonElement);
	if (index < 0) return;
	// 一行有几格按实际排版算，窗口宽窄都对。
	const top = cells[0]?.offsetTop ?? 0;
	const perRow = Math.max(1, cells.filter((cell) => cell.offsetTop === top).length);
	const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: perRow, ArrowUp: -perRow }[event.key];
	if (!step) return;
	event.preventDefault();
	cells[Math.min(cells.length - 1, Math.max(0, index + step))]?.focus();
}
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<ul class="grid" class:busy bind:this={grid} aria-label={label} aria-busy={busy || undefined} {onkeydown}>
	{#each items as item (item.id)}
		{@const rank = order ? order.indexOf(item.id) : selected === item.id ? 0 : -1}
		<li>
			<button
				type="button"
				class="cell"
				aria-pressed={rank >= 0}
				aria-disabled={locked && rank < 0 ? true : undefined}
				title={item.filename}
				onclick={() => (locked && rank < 0 ? undefined : onselect(item))}
				ondblclick={() => onpick?.(item)}
			>
				<span class="frame">
					<img src={item.path} alt="" width={item.width} height={item.height} loading="lazy" decoding="async" />
				</span>
				<span class="name">{item.filename}</span>
				{#if rank >= 0}
					<span class="tick" aria-hidden="true">
						{#if order}<span class="rank">{rank + 1}</span>{:else}<Check size={13} strokeWidth={2.4} />{/if}
					</span>
				{/if}
			</button>
		</li>
	{/each}
</ul>

<style>
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr));
		gap: var(--s-3);
		margin: 0;
		padding: 0;
		list-style: none;
		transition: opacity var(--t-2) var(--ease-out);
	}
	.busy {
		opacity: 0.6;
	}
	.cell {
		position: relative;
		display: grid;
		gap: 0.35rem;
		inline-size: 100%;
		padding: 0.35rem;
		border: 1px solid transparent;
		border-radius: var(--r-ctl);
		background: none;
		color: var(--ink-soft);
		font: inherit;
		text-align: start;
		cursor: pointer;
		transition:
			background-color var(--t-1) var(--ease-out),
			border-color var(--t-1) var(--ease-out);
	}
	.cell:hover {
		background: var(--hover);
	}
	.cell[aria-disabled='true'] {
		opacity: 0.45;
		cursor: not-allowed;
	}
	.cell[aria-disabled='true']:hover {
		background: none;
	}
	.cell[aria-pressed='true'] {
		border-color: var(--ultramarine);
		background: var(--tint-info);
		color: var(--ink);
	}
	.frame {
		display: block;
		aspect-ratio: 1;
		overflow: hidden;
		border-radius: calc(var(--r-ctl) - 1px);
		/* 透明图底下垫一层浅格，看得出哪里是透明的。 */
		background:
			repeating-conic-gradient(var(--paper-lo) 0 25%, var(--paper-hi) 0 50%) 0 0 / 14px 14px;
		box-shadow: inset 0 0 0 1px var(--line);
	}
	img {
		display: block;
		inline-size: 100%;
		block-size: 100%;
		object-fit: cover;
		transition: transform var(--t-3) var(--ease-out);
	}
	.cell:hover img {
		transform: scale(1.04);
	}
	.name {
		overflow: hidden;
		font-size: var(--fs--2);
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.tick {
		position: absolute;
		inset-block-start: 0.65rem;
		inset-inline-end: 0.65rem;
		display: grid;
		place-items: center;
		inline-size: 1.3rem;
		block-size: 1.3rem;
		border-radius: 50%;
		background: var(--ultramarine);
		color: var(--chalk-hi);
		box-shadow: 0 0 0 2px var(--paper-hi);
		animation: pop var(--t-2) var(--ease-settle);
	}
	.rank {
		font-size: var(--fs--2);
		font-variant-numeric: tabular-nums;
		line-height: 1;
	}
	@keyframes pop {
		from {
			transform: scale(0.4);
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		img,
		.tick {
			transition: none;
			animation: none;
		}
	}
</style>
