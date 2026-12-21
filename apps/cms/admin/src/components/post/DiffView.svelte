<script lang="ts">
import { type DiffChunk, diffLines, foldSame } from './diff.ts';

/** 两段正文的逐行差异：删去的行划线、新写的行加底色，远离改动的相同行折起来，可以点开。 */
let { before, after }: { before: string; after: string } = $props();

const lines = $derived(diffLines(before, after));
let expanded = $state(false);
const added = $derived(lines.filter((line) => line.kind === 'add').length);
const removed = $derived(lines.filter((line) => line.kind === 'del').length);
// 没有改动时折起来就什么也看不到了，直接给全文。
const changed = $derived(added + removed > 0);
const chunks = $derived<DiffChunk[]>(expanded || !changed ? lines : foldSame(lines));
</script>

<div class="diff">
	<p class="sum">
		{#if added || removed}
			{#if added}<span class="plus">新增 {added} 行</span>{/if}
			{#if removed}<span class="minus">删去 {removed} 行</span>{/if}
		{:else}
			<span>正文和现在一样</span>
		{/if}
		{#if changed}
			<button type="button" class="toggle" onclick={() => (expanded = !expanded)}>{expanded ? '只看改动' : '展开全文'}</button>
		{/if}
	</p>
	{#key expanded}
		<div class="sheet appear" role="table" aria-label="正文差异">
			{#each chunks as chunk, index (index)}
				{#if chunk.kind === 'fold'}
					<button type="button" class="fold" onclick={() => (expanded = true)}>… {chunk.count} 行没有变化</button>
				{:else}
					<div class={['row', chunk.kind]} role="row">
						<span class="no" role="cell">{chunk.old ?? ''}</span>
						<span class="no" role="cell">{chunk.new ?? ''}</span>
						<span class="sign" role="cell" aria-label={chunk.kind === 'add' ? '新增' : chunk.kind === 'del' ? '删去' : undefined}>{chunk.kind === 'add' ? '+' : chunk.kind === 'del' ? '−' : ''}</span>
						<span class="text" role="cell">{chunk.text || ' '}</span>
					</div>
				{/if}
			{/each}
		</div>
	{/key}
</div>

<style>
	.diff {
		display: grid;
		gap: var(--s-2);
	}
	.sum {
		display: flex;
		align-items: center;
		gap: var(--s-3);
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	.plus {
		color: var(--green);
	}
	.minus {
		color: var(--red);
	}
	.toggle {
		margin-inline-start: auto;
		padding: 0.2rem 0.5rem;
		border: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		cursor: pointer;
		transition: background-color var(--t-1) var(--ease-rise);
	}
	.toggle:hover {
		background: var(--hover);
	}
	.sheet {
		overflow-x: auto;
		border: 1px solid var(--line);
		background: var(--paper-hi);
		font-family: var(--f-mono);
		font-size: 0.8125rem;
		line-height: 1.7;
	}
	.row {
		display: grid;
		grid-template-columns: 3rem 3rem 1.5rem minmax(0, 1fr);
	}
	.no {
		padding-inline-end: 0.6rem;
		border-inline-end: 1px solid var(--line);
		color: var(--ink-faint);
		text-align: end;
		font-variant-numeric: tabular-nums;
		user-select: none;
	}
	.sign {
		text-align: center;
		user-select: none;
	}
	.text {
		padding-inline-end: var(--s-4);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.add {
		background: var(--tint-ok);
	}
	.add .sign {
		color: var(--green);
	}
	.del {
		background: var(--red-wash);
	}
	.del .sign {
		color: var(--red);
	}
	.del .text {
		color: color-mix(in oklab, var(--ink) 75%, var(--red));
		text-decoration: line-through;
		text-decoration-color: color-mix(in oklab, var(--red) 55%, transparent);
	}
	.fold {
		display: block;
		inline-size: 100%;
		padding: 0.3rem var(--s-4);
		border: 0;
		border-block: 1px dashed var(--line);
		background: var(--paper-lo);
		color: var(--ink-soft);
		font-family: var(--f-serif);
		font-size: var(--fs--2);
		letter-spacing: 0.06em;
		text-align: start;
		cursor: pointer;
		transition: color var(--t-1) var(--ease-rise);
	}
	.fold:hover {
		color: var(--ink);
	}
</style>
