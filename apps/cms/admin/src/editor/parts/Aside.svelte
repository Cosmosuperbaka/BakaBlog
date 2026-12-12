<script lang="ts">
import type { LintIssue } from '@bakablog/contract';
import { levelName } from '../cm/issues.ts';
import type { OutlineItem } from '../outline.ts';
import type { AsidePanel } from '../prefs.ts';
import { X } from './icons.ts';

let {
	panel,
	outline,
	current,
	issues,
	onpanel,
	onclose,
	onjump,
	onissue,
}: {
	panel: AsidePanel;
	outline: readonly OutlineItem[];
	current: number;
	/** 已按严重程度排好，index 是它在页面原始数组里的位置。 */
	issues: readonly { issue: LintIssue; index: number; line: number | null }[];
	onpanel: (panel: AsidePanel) => void;
	onclose: () => void;
	onjump: (line: number) => void;
	onissue: (index: number) => void;
} = $props();

const tabs: { id: AsidePanel; label: string }[] = [
	{ id: 'outline', label: '大纲' },
	{ id: 'issues', label: '检查' },
];

function onTabKey(event: KeyboardEvent) {
	if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
	event.preventDefault();
	const next = panel === 'outline' ? 'issues' : 'outline';
	onpanel(next);
	(event.currentTarget as HTMLElement).parentElement
		?.querySelector<HTMLElement>(`[data-tab="${next}"]`)
		?.focus();
}

const counts = $derived({
	error: issues.filter((x) => x.issue.level === 'error').length,
	warning: issues.filter((x) => x.issue.level === 'warning').length,
	hint: issues.filter((x) => x.issue.level === 'hint').length,
});
</script>

<aside class="aside" aria-label="大纲与检查">
	<div class="head">
		<div class="tabs" role="tablist" aria-label="侧栏">
			{#each tabs as tab (tab.id)}
				<button
					type="button"
					role="tab"
					data-tab={tab.id}
					id="aside-tab-{tab.id}"
					aria-selected={panel === tab.id}
					aria-controls="aside-panel"
					tabindex={panel === tab.id ? 0 : -1}
					onclick={() => onpanel(tab.id)}
					onkeydown={onTabKey}
				>
					{tab.label}
					{#if tab.id === 'issues' && issues.length}
						<span class="count" data-level={counts.error ? 'error' : counts.warning ? 'warning' : 'hint'}
							>{issues.length}</span
						>
					{/if}
				</button>
			{/each}
		</div>
		<button type="button" class="close" aria-label="收起侧栏" onclick={onclose}>
			<X size={15} strokeWidth={1.7} aria-hidden="true" />
		</button>
	</div>
	<div class="body" id="aside-panel" role="tabpanel" aria-labelledby="aside-tab-{panel}">
		{#if panel === 'outline'}
			{#if outline.length === 0}
				<p class="empty">还没有标题。用「##」起一个章节，它就会出现在这里。</p>
			{:else}
				<ol class="outline">
					{#each outline as item, i (item.line)}
						<li style:--depth={Math.max(0, item.depth - 2)}>
							<button
								type="button"
								class:current={i === current}
								aria-current={i === current ? 'location' : undefined}
								onclick={() => onjump(item.line)}
							>
								{item.text}
							</button>
						</li>
					{/each}
				</ol>
			{/if}
		{:else if issues.length === 0}
			<p class="empty">没有发现问题。发布前的检查结果会列在这里。</p>
		{:else}
			<ul class="issues">
				{#each issues as { issue, index, line } (index)}
					<li>
						<button
							type="button"
							data-level={issue.level}
							disabled={line === null}
							onclick={() => onissue(index)}
						>
							<span class="dot" aria-hidden="true"></span>
							<span class="msg">
								<span class="meta">{levelName[issue.level]}{line !== null ? ` · 第 ${line} 行` : ' · 全文'}</span>
								{issue.message}
							</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</aside>

<style>
	.aside {
		display: flex;
		flex-direction: column;
		min-block-size: 0;
		block-size: 100%;
		font-size: var(--fs--1);
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--s-2);
		padding: var(--s-2) var(--s-2) 0 var(--s-3);
	}
	.tabs {
		display: flex;
		gap: var(--s-3);
	}
	.tabs button {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: var(--s-1);
		padding: var(--s-1) 0;
		border: none;
		background: none;
		color: var(--ink-soft);
		font: inherit;
		cursor: pointer;
		transition: color var(--t-1);
	}
	.tabs button::after {
		content: '';
		position: absolute;
		inset: auto 0 -1px;
		block-size: 1px;
		background: var(--accent);
		scale: 0 1;
		transition: scale var(--t-2) var(--ease-out);
	}
	.tabs button[aria-selected='true'] {
		color: var(--ink);
	}
	.tabs button[aria-selected='true']::after {
		scale: 1 1;
	}
	.tabs button:hover {
		color: var(--ink);
	}
	.tabs button:focus-visible,
	.close:focus-visible,
	.body button:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
		border-radius: 2px;
	}
	.count {
		min-inline-size: 1.25rem;
		padding: 0 0.3rem;
		border-radius: var(--r-round);
		color: var(--chalk-hi);
		font-family: var(--f-mono);
		font-size: var(--fs--2);
		line-height: 1.35;
		text-align: center;
	}
	.count[data-level='error'] {
		background: var(--danger);
	}
	.count[data-level='warning'] {
		background: var(--warn);
	}
	.count[data-level='hint'] {
		background: var(--ink-faint);
	}
	.close {
		display: grid;
		place-items: center;
		inline-size: 1.75rem;
		block-size: 1.75rem;
		border: none;
		border-radius: var(--r-ctl);
		background: none;
		color: var(--ink-faint);
		cursor: pointer;
		transition:
			background-color var(--t-1),
			color var(--t-1);
	}
	.close:hover {
		background: var(--chalk-lo);
		color: var(--ink);
	}
	.close:active {
		background: var(--sand);
	}
	.body {
		flex: 1;
		min-block-size: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: var(--s-3) var(--s-2) var(--s-5);
		border-block-start: 1px solid var(--line);
		margin-block-start: -1px;
	}
	.empty {
		margin: var(--s-2) var(--s-2);
		color: var(--ink-faint);
		font-family: var(--f-kai);
		line-height: 1.7;
	}
	ol,
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.outline button {
		display: block;
		inline-size: 100%;
		padding: 0.25rem var(--s-2) 0.25rem calc(var(--s-2) + var(--depth) * 1em);
		border: none;
		border-radius: var(--r-ctl);
		background: none;
		color: var(--ink-soft);
		font: inherit;
		line-height: 1.55;
		text-align: start;
		cursor: pointer;
		transition:
			background-color var(--t-1),
			color var(--t-1),
			box-shadow var(--t-2) var(--ease-out);
	}
	.outline button:hover {
		background: var(--chalk-lo);
		color: var(--ink);
	}
	.outline button:active {
		background: var(--sand);
	}
	.outline button.current {
		color: var(--ink);
		box-shadow: inset 2px 0 0 var(--accent);
	}
	.issues li + li {
		margin-block-start: 2px;
	}
	.issues button {
		display: flex;
		gap: var(--s-2);
		inline-size: 100%;
		padding: var(--s-2);
		border: none;
		border-radius: var(--r-ctl);
		background: none;
		color: var(--ink);
		font: inherit;
		line-height: 1.6;
		text-align: start;
		cursor: pointer;
		transition: background-color var(--t-1);
	}
	.issues button:hover:not(:disabled) {
		background: var(--chalk-lo);
	}
	.issues button:active:not(:disabled) {
		background: var(--sand);
	}
	.issues button:disabled {
		cursor: default;
	}
	.dot {
		flex: none;
		inline-size: 0.55rem;
		block-size: 0.55rem;
		margin-block-start: 0.45rem;
		border-radius: 50%;
	}
	[data-level='error'] .dot {
		background: var(--danger);
	}
	[data-level='warning'] .dot {
		background: var(--warn);
	}
	[data-level='hint'] .dot {
		box-shadow: inset 0 0 0 1.5px var(--ink-faint);
	}
	.meta {
		display: block;
		color: var(--ink-faint);
		font-size: var(--fs--2);
	}
</style>
