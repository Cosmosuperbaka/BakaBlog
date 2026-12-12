<script lang="ts">
import type { SaveState } from '../types.ts';

let {
	words,
	minutes,
	selected,
	line,
	column,
	saveState,
	counts,
	compact,
	onissues,
}: {
	words: number;
	minutes: number;
	selected: number;
	line: number;
	column: number;
	saveState: SaveState | undefined;
	counts: { error: number; warning: number; hint: number };
	compact: boolean;
	onissues: (() => void) | undefined;
} = $props();

const saveText: Record<SaveState, string> = {
	saved: '已保存',
	saving: '正在保存',
	dirty: '有改动未保存',
	error: '保存失败',
};
const total = $derived(counts.error + counts.warning + counts.hint);
const fmt = new Intl.NumberFormat('zh-CN');
</script>

<footer class="status" class:compact>
	<span class="words">
		{fmt.format(words)} 字{#if !compact && words > 0}<span class="soft dot">约 {minutes} 分钟读完</span>{/if}
	</span>
	{#if selected > 0}
		<span class="soft">选中 {fmt.format(selected)} 字</span>
	{/if}
	{#if !compact}
		<span class="soft pos">第 {line} 行，第 {column} 列</span>
	{/if}
	<span class="spring"></span>
	{#if onissues && !compact}
		<button type="button" class="issues" onclick={onissues} aria-label="检查结果：{total ? `${counts.error} 个错误，${counts.warning} 个建议，${counts.hint} 个提示` : '没有问题'}">
			{#if total === 0}
				<span class="ok">检查通过</span>
			{:else}
				<span>检查</span>
				{#if counts.error}<span class="n" data-level="error">{counts.error}</span>{/if}
				{#if counts.warning}<span class="n" data-level="warning">{counts.warning}</span>{/if}
				{#if counts.hint}<span class="n" data-level="hint">{counts.hint}</span>{/if}
			{/if}
		</button>
	{/if}
	{#if saveState}
		<span class="save" data-state={saveState} role="status">
			<span class="mark" aria-hidden="true"></span>{saveText[saveState]}
		</span>
	{/if}
</footer>

<style>
	.status {
		display: flex;
		align-items: center;
		gap: var(--s-4);
		min-block-size: 2rem;
		padding: 0 var(--s-4);
		border-block-start: 1px solid var(--line);
		color: var(--ink-soft);
		font-size: var(--fs--2);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		overflow: hidden;
	}
	.status.compact {
		padding-inline: var(--s-3);
	}
	.soft {
		color: var(--ink-faint);
	}
	.dot::before {
		content: '·';
		margin-inline: 0.4em;
	}
	.spring {
		flex: 1;
	}
	.issues {
		display: inline-flex;
		align-items: center;
		gap: var(--s-2);
		padding: 0.05rem var(--s-2);
		border: 1px solid transparent;
		border-radius: var(--r-ctl);
		background: none;
		color: inherit;
		font: inherit;
		cursor: pointer;
		transition:
			background-color var(--t-1),
			border-color var(--t-1);
	}
	.issues:hover {
		background: var(--chalk-lo);
		border-color: var(--line);
	}
	.issues:active {
		background: var(--sand);
	}
	.issues:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 1px;
	}
	.n {
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		font-family: var(--f-mono);
	}
	.n::before {
		content: '';
		inline-size: 0.45rem;
		block-size: 0.45rem;
		border-radius: 50%;
	}
	.n[data-level='error']::before {
		background: var(--danger);
	}
	.n[data-level='warning']::before {
		background: var(--warn);
	}
	.n[data-level='hint']::before {
		box-shadow: inset 0 0 0 1.2px var(--ink-faint);
	}
	.ok {
		color: var(--ok);
	}
	.save {
		display: inline-flex;
		align-items: center;
		gap: var(--s-2);
	}
	.mark {
		inline-size: 0.45rem;
		block-size: 0.45rem;
		border-radius: 50%;
		background: var(--ok);
		transition: background-color var(--t-2);
	}
	.save[data-state='dirty'] .mark {
		background: var(--warn);
	}
	.save[data-state='saving'] .mark {
		background: var(--ultramarine);
		animation: pulse 1s var(--ease-in-out) infinite alternate;
	}
	.save[data-state='error'] {
		color: var(--danger);
	}
	.save[data-state='error'] .mark {
		background: var(--danger);
	}
	@keyframes pulse {
		to {
			opacity: 0.3;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.save[data-state='saving'] .mark {
			animation: none;
		}
	}
	@media (width < 40rem) {
		.pos {
			display: none;
		}
	}
</style>
