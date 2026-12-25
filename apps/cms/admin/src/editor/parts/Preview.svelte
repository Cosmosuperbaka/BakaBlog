<script lang="ts">
import type { MediaInfo, PostCard } from '@bakablog/markdown/render';
import { onDestroy } from 'svelte';
import { imageUrl } from '../../lib/base.ts';
import { linkTarget } from '../link.ts';
import { RenderClient } from '../preview/client.ts';
import { applyPatch } from '../preview/patch.ts';
import type { RenderRequest } from '../preview/protocol.ts';
import { proseRoot } from '../preview/shadow.ts';
import { CircleAlert } from './icons.ts';

/** 排好版的正文，与前台用同一套渲染与样式。挂载期间跟着 value 更新。 */
let {
	value,
	media,
	posts,
	readerOrigin,
}: {
	value: string;
	media: ReadonlyMap<string, MediaInfo> | undefined;
	posts: ReadonlyMap<string, PostCard> | undefined;
	readerOrigin: string | null;
} = $props();

let host: HTMLDivElement | undefined = $state();
let article: HTMLElement | undefined = $state();
let ready = $state(false);
let busy = $state(false);
let error = $state<string | null>(null);
let client: RenderClient | null = null;
/** 上一次渲染花的时间：长文渲染慢，停顿的等待跟着放长，免得一直排队。 */
let lastCost = 0;
let sentAt = 0;

$effect(() => {
	if (!host) return;
	const root = proseRoot(host, 'page');
	article = root.article;
	const stop = new AbortController();
	for (const type of ['click', 'auxclick'] as const)
		root.article.addEventListener(type, (event) => follow(event, root.root), {
			signal: stop.signal,
		});
	return () => stop.abort();
});

/** 预览挂在后台的网址下：图片换成后台里的地址；站内链接换成前台的地址，另开标签，写作的页面留在原处。 */
function retarget(fresh: DocumentFragment) {
	for (const image of fresh.querySelectorAll('img[src]'))
		image.setAttribute('src', imageUrl(image.getAttribute('src') ?? ''));
	for (const link of fresh.querySelectorAll<HTMLAnchorElement>('a[href]:not([target])')) {
		const url = linkTarget(link.getAttribute('href') ?? '', readerOrigin);
		if (url) Object.assign(link, { href: url, target: '_blank', rel: 'noopener' });
	}
}
/** 脚注与标题的锚点在影子树里，浏览器找不到，还会改掉后台的地址，所以自己滚过去。 */
function follow(event: MouseEvent, root: ShadowRoot) {
	const from = event.target instanceof Element ? event.target : null;
	const href = from?.closest('a[href]:not([target])')?.getAttribute('href');
	if (!href || /^mailto:/i.test(href) || (event.type === 'auxclick' && event.button !== 1)) return;
	event.preventDefault();
	const spot = href.startsWith('#') && root.getElementById(decode(href.slice(1)));
	if (!spot) return;
	spot.scrollIntoView({ block: 'center' });
	// 用键盘的人接着从这里往下走。
	spot.setAttribute('tabindex', '-1');
	spot.focus({ preventScroll: true });
}
function decode(id: string) {
	try {
		return decodeURIComponent(id);
	} catch {
		return id;
	}
}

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
			if (!article) return;
			applyPatch(article, html, retarget);
			error = null;
			ready = true;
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
	if (!article) return;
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

<div class="preview">
	<div class="host" bind:this={host} class:hidden={empty && ready} class:shown={ready}></div>
	{#if empty}
		<p class="state empty appear">正文还是空的。写下第一段，这里就会出现排好版的样子。</p>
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
	}
	.hidden {
		display: none;
	}
	.shown {
		animation: ui-rise var(--t-3) var(--ease-rise);
	}
	.state {
		margin: 0;
		padding: var(--s-7) var(--s-6);
		color: var(--ink-soft);
		font-family: var(--f-serif);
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
		background: var(--paper-hi);
		color: var(--ink-soft);
		font-size: var(--fs--2);
		animation: ui-appear var(--t-2) var(--ease-rise) var(--t-2) backwards;
	}
	.error {
		display: flex;
		align-items: flex-start;
		gap: var(--s-2);
		max-inline-size: 26rem;
		padding: var(--s-2) var(--s-3);
		border: 1px solid color-mix(in oklab, var(--red) 40%, var(--line));
		background: var(--paper-hi);
		color: var(--red);
		pointer-events: auto;
		animation: ui-appear var(--t-2) var(--ease-rise);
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
		border: 1px solid var(--ink);
		background: var(--paper);
		color: var(--ink);
		font: inherit;
		font-size: var(--fs--1);
		cursor: pointer;
		transition: background-color var(--t-1);
	}
	.error button:hover {
		background: var(--paper-lo);
	}
	.error button:active {
		background: var(--paper-lo);
	}
	.error button:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 1px;
	}
</style>
