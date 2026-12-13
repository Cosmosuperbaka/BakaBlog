<script lang="ts">
import type { LintIssue, TextStats } from '@bakablog/contract';
import CircleAlert from '@lucide/svelte/icons/circle-alert';
import CircleCheck from '@lucide/svelte/icons/circle-check';
import Lightbulb from '@lucide/svelte/icons/lightbulb';
import TriangleAlert from '@lucide/svelte/icons/triangle-alert';

/**
 * 发布前检查的结果：错误、建议、提示按轻重排，带行号的点一下跳到正文那一行。
 * stats 只有服务器复核过才有。
 */
let {
	issues,
	stats = null,
	onlocate,
}: {
	issues: readonly LintIssue[];
	stats?: TextStats | null | undefined;
	onlocate: (line: number) => void;
} = $props();

const order = { error: 0, warning: 1, hint: 2 } as const;
const sorted = $derived(
	[...issues].sort((a, b) => order[a.level] - order[b.level] || (a.line ?? 0) - (b.line ?? 0)),
);
const icons = { error: CircleAlert, warning: TriangleAlert, hint: Lightbulb };
const names = { error: '要改', warning: '建议', hint: '提示' };
const errors = $derived(issues.filter((issue) => issue.level === 'error').length);
</script>

<div class="check">
	{#if stats}
		<p class="stats">
			<span><b>{stats.words.toLocaleString('zh-CN')}</b> 字</span>
			<span><b>{stats.images}</b> 张图</span>
			<span>约 <b>{stats.readingMinutes}</b> 分钟读完</span>
		</p>
	{/if}
	{#if sorted.length === 0}
		<p class="clear"><CircleCheck size={16} strokeWidth={1.7} aria-hidden="true" />没有发现问题。</p>
	{:else}
		<p class="sum" class:bad={errors > 0}>
			{errors ? `有 ${errors} 处要改，改完再发布` : '没有必须改的，下面是一些建议'}
		</p>
		<ul class="list">
			{#each sorted as issue, index (index)}
				{@const Icon = icons[issue.level]}
				<li data-level={issue.level}>
					{#if issue.line !== null}
						{@const line = issue.line}
						<button type="button" class="row" onclick={() => onlocate(line)}>
							<Icon size={15} strokeWidth={1.7} aria-label={names[issue.level]} />
							<span class="msg">{issue.message}</span>
							<span class="line">第 {line} 行</span>
						</button>
					{:else}
						<div class="row">
							<Icon size={15} strokeWidth={1.7} aria-label={names[issue.level]} />
							<span class="msg">{issue.message}</span>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.check {
		display: grid;
		gap: var(--s-2);
	}
	.stats {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem var(--s-3);
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	.stats b {
		color: var(--ink);
		font-weight: inherit;
		font-variant-numeric: tabular-nums;
	}
	.clear {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		color: var(--malachite);
		font-size: var(--fs--1);
	}
	.sum {
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	.sum.bad {
		color: var(--cinnabar);
	}
	.list {
		display: grid;
		margin: 0 calc(-1 * var(--s-2));
		padding: 0;
		list-style: none;
	}
	.row {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: start;
		gap: 0.5rem;
		inline-size: 100%;
		padding: 0.45rem var(--s-2);
		border: 0;
		border-radius: var(--r-ctl);
		background: none;
		color: var(--ink);
		font: inherit;
		font-size: var(--fs--1);
		line-height: 1.6;
		text-align: start;
	}
	button.row {
		cursor: pointer;
		transition: background-color var(--t-1) var(--ease-out);
	}
	button.row:hover {
		background: var(--hover);
	}
	.row :global(svg) {
		margin-block-start: 0.2em;
	}
	[data-level='error'] :global(svg) {
		color: var(--cinnabar);
	}
	[data-level='warning'] :global(svg) {
		color: color-mix(in oklab, var(--gamboge) 75%, var(--ink));
	}
	[data-level='hint'] :global(svg) {
		color: var(--ultramarine);
	}
	.line {
		color: var(--ink-soft);
		font-size: var(--fs--2);
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
</style>
