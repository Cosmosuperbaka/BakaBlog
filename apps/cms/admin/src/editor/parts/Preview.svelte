<script lang="ts">
import type { MediaInfo, PostCard } from '@bakablog/markdown/render';
import { onDestroy } from 'svelte';
import { RenderClient } from '../preview/client.ts';
import { applyPatch } from '../preview/patch.ts';
import type { RenderRequest } from '../preview/protocol.ts';
import { proseRoot } from '../preview/shadow.ts';
import type { Channel } from '../types.ts';
import { CircleAlert } from './icons.ts';

let {
	value,
	channel,
	media,
	posts,
	visible,
	onpreview,
	onupdated,
	onlayout,
	scroller = $bindable(),
	article = $bindable(),
}: {
	value: string;
	channel: Channel;
	media: ReadonlyMap<string, MediaInfo> | undefined;
	posts: ReadonlyMap<string, PostCard> | undefined;
	visible: boolean;
	onpreview: ((root: ShadowRoot) => void) | undefined;
	/** 内容换过一次之后调用，用来重新对齐滚动。 */
	onupdated: () => void;
	/** 内容尺寸变了（图片、字体加载完）之后调用。 */
	onlayout: () => void;
	scroller?: HTMLDivElement | undefined;
	article?: HTMLElement | null;
} = $props();

let host: HTMLDivElement | undefined = $state();
let root: ShadowRoot | null = null;
let ready = $state(false);
let busy = $state(false);
let error = $state<string | null>(null);
let client: RenderClient | null = null;
/** 上一次渲染花的时间：长文渲染慢，停顿的等待跟着放长，免得一直排队。 */
let lastCost = 0;
let sentAt = 0;

$effect(() => {
	if (!host) return;
	const made = proseRoot(host, channel);
	root = made.root;
	article = made.article;
});

$effect(() => {
	if (!article) return;
	const observer = new ResizeObserver(() => onlayout());
	observer.observe(article);
	return () => observer.disconnect();
});

function context(): RenderRequest['context'] {
	// 页面可能传响应式的 Map，结构化克隆前转成普通的。
	return {
		...(media ? { media: new Map(media) } : {}),
		...(posts ? { posts: new Map(posts) } : {}),
	};
}

function send(text: string) {
	client ??= new RenderClient({
		result: ({ html }) => {
			lastCost = performance.now() - sentAt;
			if (!article || !root) return;
			applyPatch(article, html);
			error = null;
			ready = true;
			onpreview?.(root);
			onupdated();
		},
		error: (message) => {
			error = message;
		},
		busy: (value) => {
			busy = value;
		},
	});
	sentAt = performance.now();
	client.render(text, context());
}

$effect(() => {
	if (!visible) return;
	const text = value;
	void media;
	void posts;
	const delay = ready ? Math.min(900, Math.max(220, lastCost * 1.5)) : 0;
	const timer = setTimeout(() => send(text), delay);
	return () => clearTimeout(timer);
});

onDestroy(() => client?.dispose());

const empty = $derived(value.trim() === '');
</script>

<div class="preview" bind:this={scroller} tabindex="-1" aria-label="预览" role="region">
	<div class="host" bind:this={host} class:hidden={empty && ready}></div>
	{#if empty}
		<p class="state empty">正文还是空的。写下第一段，这里就会出现排好版的样子。</p>
	{:else if !ready && !error}
		<p class="state">正在准备预览……</p>
	{/if}
</div>
<div class="flags" aria-live="polite">
	{#if error}
		<div class="error" role="alert">
			<CircleAlert size={16} strokeWidth={1.7} aria-hidden="true" />
			<div>
				<p class="title">{ready ? '预览没有更新' : '预览没能显示'}</p>
				<p class="detail">{error}。正文没有受影响，{ready ? '这里先留着上一次的样子；' : ''}改动正文或点「重试」会再渲染一次。</p>
			</div>
			<button type="button" onclick={() => send(value)}>重试</button>
		</div>
	{:else if busy && ready}
		<span class="busy">正在更新</span>
	{/if}
</div>

<style>
	.preview {
		position: relative;
		block-size: 100%;
		overflow-y: auto;
		overscroll-behavior: contain;
		outline: none;
	}
	.hidden {
		display: none;
	}
	.state {
		margin: 0;
		padding: var(--s-7) var(--s-6);
		color: var(--ink-faint);
		font-family: var(--f-kai);
		font-size: var(--fs-0);
		text-align: center;
	}
	.flags {
		position: absolute;
		inset: var(--s-3) var(--s-3) auto auto;
		display: flex;
		justify-content: flex-end;
		max-inline-size: calc(100% - var(--s-6));
		pointer-events: none;
	}
	.busy {
		padding: 0.1rem 0.6rem;
		border: 1px solid var(--line);
		border-radius: var(--r-round);
		background: var(--chalk-hi);
		color: var(--ink-faint);
		font-size: var(--fs--2);
		animation: fade-in var(--t-2) var(--ease-out) var(--t-2) both;
	}
	.error {
		display: flex;
		align-items: flex-start;
		gap: var(--s-2);
		max-inline-size: 26rem;
		padding: var(--s-2) var(--s-3);
		border: 1px solid color-mix(in oklab, var(--danger) 40%, var(--line));
		border-radius: var(--r-ctl);
		background: var(--chalk-hi);
		box-shadow: var(--shadow-float);
		color: var(--danger);
		pointer-events: auto;
		animation: fade-in var(--t-2) var(--ease-out);
	}
	.error :global(svg) {
		flex: none;
		margin-block-start: 0.2rem;
	}
	.title {
		margin: 0;
		color: var(--ink);
		font-size: var(--fs--1);
	}
	.detail {
		margin: 0.15rem 0 0;
		color: var(--ink-soft);
		font-size: var(--fs--2);
		line-height: 1.6;
	}
	.error button {
		flex: none;
		padding: 0.1rem 0.6rem;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-ctl);
		background: var(--chalk);
		color: var(--ink);
		font: inherit;
		font-size: var(--fs--1);
		cursor: pointer;
		transition: background-color var(--t-1);
	}
	.error button:hover {
		background: var(--chalk-lo);
	}
	.error button:active {
		background: var(--sand);
	}
	.error button:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 1px;
	}
	@keyframes fade-in {
		from {
			opacity: 0;
		}
	}
</style>
