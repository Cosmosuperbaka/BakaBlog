<script lang="ts">
import type { LintIssue } from '@bakablog/contract';
import { flow, leave } from '../ui/motion.ts';
import Tick from '../ui/Tick.svelte';

/** 发布前检查的结果：按轻重排，带行号的点一下跳到正文那一行。 */
let {
	issues,
	ready = true,
	error = '',
	onlocate,
}: {
	issues: readonly LintIssue[];
	/** 站内索引还没读到时先不下结论。 */
	ready?: boolean;
	/** 没能检查的原因。 */
	error?: string;
	onlocate: (line: number) => void;
} = $props();

const order = { error: 0, warning: 1, hint: 2 } as const;
const sorted = $derived(
	[...issues].sort((a, b) => order[a.level] - order[b.level] || (a.line ?? 0) - (b.line ?? 0)),
);
/** 一条问题认规则与第几次出现，不认行号：上面多写了几行，下面的问题还是原来那几条。 */
const entries = $derived.by(() => {
	const seen = new Map<string, number>();
	return sorted.map((issue) => {
		const nth = seen.get(issue.code) ?? 0;
		seen.set(issue.code, nth + 1);
		return { issue, key: `${issue.code}:${nth}` };
	});
});
const marks = { error: '✗', warning: '!', hint: '·' };
const names = { error: '要改', warning: '建议', hint: '提示' };
</script>

{#if error}
	<p class="wait" role="status">{error}。接着写，停笔后会再试一次。</p>
{:else if !ready && !sorted.length}
	<p class="wait">正在读取站内的图片与文章……</p>
{:else}
	<ul {@attach flow}>
		{#each entries as { issue, key } (key)}
			<li data-level={issue.level} out:leave>
				<span class="mark" role="img" aria-label={names[issue.level]}>{marks[issue.level]}</span>
				{#if issue.line !== null}
					{@const line = issue.line}
					<button type="button" title="跳到这一行" onclick={() => onlocate(line)}>{issue.message}<span class="line">第 {line} 行</span></button>
				{:else}
					<span>{issue.message}</span>
				{/if}
			</li>
		{:else}
			<li><span class="mark" aria-hidden="true"><Tick size={15} strokeWidth={2.2} /></span><span>没有发现问题，可以发布。</span></li>
		{/each}
	</ul>
{/if}

<style>
	ul {
		display: grid;
		gap: 0.375rem;
		margin: 0;
		padding: 0;
		font-size: var(--fs--1);
		line-height: 1.6;
		list-style: none;
	}
	li {
		display: grid;
		grid-template-columns: 1.125rem minmax(0, 1fr);
		gap: 0.375rem;
	}
	.mark {
		font-family: var(--f-bold);
		font-weight: 700;
	}
	[data-level='error'] .mark {
		color: var(--red);
	}
	[data-level='warning'] .mark {
		color: var(--ochre);
	}
	[data-level='hint'] {
		color: var(--ink-soft);
	}
	button {
		padding: 0;
		border: 0;
		color: inherit;
		font: inherit;
		text-align: start;
		background: none;
		cursor: pointer;
	}
	button:hover {
		text-decoration: underline 1px var(--red);
		text-underline-offset: 0.3em;
	}
	.line {
		margin-inline-start: 0.5em;
		color: var(--ink-soft);
		font-size: var(--fs--2);
		white-space: nowrap;
	}
	.wait {
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
</style>
