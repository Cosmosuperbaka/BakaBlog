<script lang="ts">
import { syntaxGuide } from '@bakablog/markdown/guide';
import { onDestroy } from 'svelte';
import { RenderClient } from '../preview/client.ts';
import { proseRoot } from '../preview/shadow.ts';
import { keyLabel, shortcutGroups } from '../shortcuts.ts';
import { X } from './icons.ts';

let { open, onclose }: { open: boolean; onclose: () => void } = $props();

let dialog: HTMLDialogElement | undefined = $state();
let tab = $state<'keys' | 'guide'>('keys');
let guideHost: HTMLDivElement | undefined = $state();
let guideState = $state<'idle' | 'loading' | 'ready' | 'error'>('idle');
let client: RenderClient | null = null;

$effect(() => {
	if (!dialog) return;
	if (open && !dialog.open) dialog.showModal();
	else if (!open && dialog.open) dialog.close();
});

// 写法说明直接用共用的说明文字，经同一个渲染器排成正文的样子。
$effect(() => {
	if (tab !== 'guide' || !guideHost || guideState !== 'idle') return;
	guideState = 'loading';
	const { article } = proseRoot(guideHost, 'tech');
	client = new RenderClient({
		result: ({ html }) => {
			article.innerHTML = html;
			guideState = 'ready';
		},
		error: () => {
			guideState = 'error';
		},
		busy: () => {},
	});
	client.render(syntaxGuide.replace(/^# .*\n+/, ''), {});
});

onDestroy(() => client?.dispose());

function tabKey(event: KeyboardEvent) {
	if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
	event.preventDefault();
	tab = tab === 'keys' ? 'guide' : 'keys';
	dialog?.querySelector<HTMLElement>(`[data-tab="${tab}"]`)?.focus();
}
</script>

<dialog
	bind:this={dialog}
	aria-labelledby="help-title"
	onclose={onclose}
	onclick={(e) => e.target === dialog && onclose()}
>
	<header>
		<h2 id="help-title">快捷键与写法</h2>
		<div class="tabs" role="tablist" aria-label="说明">
			<button type="button" role="tab" data-tab="keys" aria-selected={tab === 'keys'} tabindex={tab === 'keys' ? 0 : -1} onclick={() => (tab = 'keys')} onkeydown={tabKey}>快捷键</button>
			<button type="button" role="tab" data-tab="guide" aria-selected={tab === 'guide'} tabindex={tab === 'guide' ? 0 : -1} onclick={() => (tab = 'guide')} onkeydown={tabKey}>正文写法</button>
		</div>
		<button type="button" class="close" aria-label="关闭" onclick={onclose}>
			<X size={17} strokeWidth={1.6} aria-hidden="true" />
		</button>
	</header>
	<div class="body" role="tabpanel">
		{#if tab === 'keys'}
			<div class="groups">
				{#each shortcutGroups as group (group.title)}
					<section>
						<h3>{group.title}</h3>
						<dl>
							{#each group.items as item (item.label)}
								<div>
									<dt>{item.label}</dt>
									<dd><kbd>{keyLabel(item.key)}</kbd></dd>
								</div>
							{/each}
						</dl>
					</section>
				{/each}
			</div>
		{/if}
		<div class="guide" class:hidden={tab !== 'guide'}>
			{#if guideState === 'loading'}
				<p class="note">正在排版写法说明……</p>
			{:else if guideState === 'error'}
				<p class="note">写法说明没能显示出来，关掉再打开试试。</p>
			{/if}
			<div bind:this={guideHost}></div>
		</div>
	</div>
</dialog>

<style>
	dialog {
		inline-size: min(46rem, calc(100vw - 2rem));
		/* 两个标签页内容高矮不同，固定高度免得切换时对话框跳动。 */
		block-size: min(44rem, calc(100dvh - 2rem));
		padding: 0;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-sheet);
		background: var(--chalk);
		box-shadow: var(--shadow-sheet), var(--shadow-float);
		color: var(--ink);
		font-family: var(--f-serif);
		overflow: hidden;
	}
	dialog[open] {
		display: flex;
		flex-direction: column;
		animation: rise var(--t-2) var(--ease-out);
	}
	dialog::backdrop {
		background: color-mix(in oklab, var(--ink) 28%, transparent);
		animation: fade var(--t-2) var(--ease-out);
	}
	header {
		display: flex;
		align-items: center;
		gap: var(--s-5);
		padding: var(--s-3) var(--s-3) 0 var(--s-5);
		border-block-end: 1px solid var(--line);
	}
	h2 {
		margin: 0;
		padding-block-end: var(--s-2);
		font-size: var(--fs-1);
		font-weight: inherit;
	}
	.tabs {
		display: flex;
		gap: var(--s-4);
		flex: 1;
	}
	.tabs button {
		position: relative;
		padding: var(--s-2) 0;
		border: none;
		background: none;
		color: var(--ink-soft);
		font: inherit;
		font-size: var(--fs--1);
		cursor: pointer;
	}
	.tabs button:hover {
		color: var(--ink);
	}
	.tabs button[aria-selected='true'] {
		color: var(--ink);
		box-shadow: inset 0 -1px 0 var(--accent, var(--ink));
	}
	button:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.close {
		display: grid;
		place-items: center;
		inline-size: 2rem;
		block-size: 2rem;
		margin-block-end: var(--s-2);
		border: none;
		border-radius: var(--r-ctl);
		background: none;
		color: var(--ink-soft);
		cursor: pointer;
		transition: background-color var(--t-1);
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
		padding: var(--s-4) var(--s-5) var(--s-6);
	}
	.groups {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(17rem, 1fr));
		gap: var(--s-5) var(--s-6);
	}
	h3 {
		margin: 0 0 var(--s-2);
		color: var(--ink-faint);
		font-size: var(--fs--2);
		font-weight: inherit;
		letter-spacing: 0.12em;
	}
	dl {
		margin: 0;
	}
	dl div {
		display: flex;
		justify-content: space-between;
		gap: var(--s-3);
		padding: 0.3rem 0;
		border-block-end: 1px dashed var(--line);
		font-size: var(--fs--1);
	}
	dt {
		color: var(--ink);
	}
	dd {
		margin: 0;
		flex: none;
	}
	kbd {
		padding: 0 0.35rem;
		border: 1px solid var(--line);
		border-block-end-width: 2px;
		border-radius: var(--r-ctl);
		background: var(--chalk-hi);
		color: var(--ink-soft);
		font-family: var(--f-mono);
		font-size: var(--fs--2);
	}
	.hidden {
		display: none;
	}
	.note {
		color: var(--ink-faint);
		font-family: var(--f-kai);
	}
	@keyframes rise {
		from {
			opacity: 0;
			translate: 0 0.5rem;
		}
	}
	@keyframes fade {
		from {
			opacity: 0;
		}
	}
</style>
