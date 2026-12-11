<script lang="ts">
import type { MediaRef, Note } from '@bakablog/contract';
import { onMount } from 'svelte';
import { flip } from 'svelte/animate';
import { fade, slide } from 'svelte/transition';
import MediaPicker from '../components/MediaPicker.svelte';
import { api, describe } from '../lib/api.ts';
import { formatDateTime } from '../lib/format.ts';
import { findMedia, loadMedia } from '../lib/media.svelte.ts';
import { confirm, toast } from '../lib/state.svelte.ts';

const pageSize = 30;
let items = $state<Note[]>([]);
let total = $state(0);
let loading = $state(true);

// 写新短记和改旧短记共用一个编辑区；editing 为空表示在写新的。
let editing = $state<Note | null>(null);
let body = $state('');
let images = $state<MediaRef[]>([]);
let picking = $state(false);
let busy = $state(false);
let composer = $state<HTMLTextAreaElement>();

async function load(offset: number) {
	loading = true;
	try {
		const page = await api.notes({ limit: pageSize, offset });
		items = offset === 0 ? page.items : [...items, ...page.items];
		total = page.total;
	} catch (error) {
		toast(describe(error), 'error');
	} finally {
		loading = false;
	}
}
onMount(() => {
	load(0);
	loadMedia().catch(() => {});
});

function reset() {
	editing = null;
	body = '';
	images = [];
}
function edit(note: Note) {
	editing = note;
	body = note.body;
	images = note.images.map((image) => ({ ...image }));
	composer?.focus();
	composer?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
const replace = (note: Note) => (items = items.map((item) => (item.id === note.id ? note : item)));

async function submit(status: 'published' | 'draft') {
	if (!body.trim() || busy) return;
	busy = true;
	try {
		if (editing) {
			replace(await api.updateNote(editing.id, { body, images }));
			toast('已保存。');
		} else {
			items = [await api.createNote({ body, images, status }), ...items];
			total++;
			toast(status === 'published' ? '已发布。' : '已存为草稿。');
		}
		reset();
	} catch (error) {
		toast(describe(error), 'error');
	} finally {
		busy = false;
	}
}

async function setPublished(note: Note, next: boolean) {
	try {
		replace(next ? await api.publishNote(note.id) : await api.unpublishNote(note.id));
		toast(next ? '已发布。' : '已撤回为草稿。');
	} catch (error) {
		toast(describe(error), 'error');
	}
}

async function remove(note: Note) {
	const ok = await confirm({
		title: '删除这条短记？',
		body: '删除后无法恢复。',
		action: '删除',
		danger: true,
	});
	if (!ok) return;
	try {
		await api.deleteNote(note.id);
		items = items.filter((item) => item.id !== note.id);
		total--;
		if (editing?.id === note.id) reset();
	} catch (error) {
		toast(describe(error), 'error');
	}
}

function onKey(event: KeyboardEvent) {
	if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') submit('published');
}
</script>

<div class="page narrow" data-channel="life">
	<header class="page-head">
		<h1>短记</h1>
		<p class="lede">不成篇的片段，想到就记一笔。</p>
	</header>

	<form class="composer" onsubmit={(event) => event.preventDefault()}>
		<textarea
			bind:this={composer}
			bind:value={body}
			class="input kai"
			rows="4"
			maxlength="2000"
			placeholder="此刻在想什么？"
			aria-label="短记内容"
			onkeydown={onKey}
		></textarea>
		{#if images.length}
			<ul class="thumbs">
				{#each images as image, index (image.mediaId)}
					<li transition:fade={{ duration: 160 }}>
						<img src={findMedia(image.mediaId)?.path} alt={image.alt} />
						<button type="button" aria-label="移除这张图" onclick={() => (images = images.filter((_, i) => i !== index))}>×</button>
					</li>
				{/each}
			</ul>
		{/if}
		<div class="composer-bar">
			<button type="button" class="btn quiet small" onclick={() => (picking = true)} disabled={images.length >= 9}>
				配图{images.length ? `（${images.length}/9）` : ''}
			</button>
			<span class="soft small num">{body.length}/2000</span>
			<span class="spacer"></span>
			{#if editing}
				<button type="button" class="btn quiet" onclick={reset}>取消</button>
				<button type="button" class="btn primary" onclick={() => submit('published')} disabled={busy || !body.trim()}>保存修改</button>
			{:else}
				<button type="button" class="btn" onclick={() => submit('draft')} disabled={busy || !body.trim()}>存草稿</button>
				<button type="button" class="btn primary" onclick={() => submit('published')} disabled={busy || !body.trim()}>发布</button>
			{/if}
		</div>
	</form>

	<section class="section">
		{#if items.length === 0 && loading}
			<p class="loading">正在读取…</p>
		{:else if items.length === 0}
			<p class="empty">还没有短记。在上面写一条，它会出现在这里。</p>
		{:else}
			<ol class="timeline">
				{#each items as note (note.id)}
					<li class:active={editing?.id === note.id} animate:flip={{ duration: 280 }} in:slide={{ duration: 280 }}>
						<p class="when">
							<time datetime={note.publishedAt ?? note.createdAt}>{formatDateTime(note.publishedAt ?? note.createdAt)}</time>
							{#if note.status === 'draft'}<span class="badge draft">草稿</span>{/if}
						</p>
						<p class="body kai">{note.body}</p>
						{#if note.images.length}
							<ul class="thumbs">
								{#each note.images as image}
									<li><img src={findMedia(image.mediaId)?.path} alt={image.alt} loading="lazy" /></li>
								{/each}
							</ul>
						{/if}
						<p class="tools">
							<button class="btn quiet small" onclick={() => edit(note)}>修改</button>
							{#if note.status === 'draft'}
								<button class="btn quiet small" onclick={() => setPublished(note, true)}>发布</button>
							{:else}
								<button class="btn quiet small" onclick={() => setPublished(note, false)}>撤回</button>
							{/if}
							<button class="btn quiet small danger" onclick={() => remove(note)}>删除</button>
						</p>
					</li>
				{/each}
			</ol>
			{#if items.length < total}
				<p class="more"><button class="btn" onclick={() => load(items.length)} disabled={loading}>再看一些</button></p>
			{/if}
		{/if}
	</section>
</div>

<MediaPicker
	bind:open={picking}
	onpick={(media) => {
		if (!images.some((image) => image.mediaId === media.id)) images = [...images, { mediaId: media.id, alt: '' }];
	}}
/>

<style>
	.composer {
		display: grid;
		gap: 0.6rem;
	}
	.composer textarea {
		font-size: var(--step-1);
		field-sizing: content;
		min-height: 7rem;
	}
	.composer-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.6rem;
	}
	.spacer {
		flex: 1;
	}
	.thumbs {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.thumbs li {
		position: relative;
		width: 5.5rem;
		aspect-ratio: 1;
		border-radius: 6px;
		overflow: hidden;
		background: var(--paper-sunk);
	}
	.thumbs img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.thumbs button {
		position: absolute;
		top: 3px;
		right: 3px;
		width: 1.4rem;
		height: 1.4rem;
		line-height: 1;
		border-radius: 50%;
		background: color-mix(in srgb, var(--ink) 75%, transparent);
		color: var(--paper);
	}
	.timeline {
		border-left: 1px solid var(--rule);
		display: grid;
		gap: 1.8rem;
	}
	.timeline > li {
		position: relative;
		padding-left: 1.4rem;
		display: grid;
		gap: 0.4rem;
	}
	.timeline > li::before {
		content: '';
		position: absolute;
		left: -4px;
		top: 0.65rem;
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--paper);
		border: 1px solid var(--life);
		transition: background-color var(--fast) ease;
	}
	.timeline > li.active::before,
	.timeline > li:hover::before {
		background: var(--life);
	}
	.when {
		display: flex;
		gap: 0.7rem;
		align-items: baseline;
		color: var(--ink-soft);
		font-size: var(--step--1);
	}
	.body {
		white-space: pre-wrap;
		font-size: 1.08rem;
		line-height: 1.9;
	}
	.tools {
		display: flex;
		gap: 0.2rem;
		margin-left: -0.5rem;
		opacity: 0.55;
		transition: opacity var(--fast) ease;
	}
	.timeline > li:hover .tools,
	.timeline > li:focus-within .tools {
		opacity: 1;
	}
	.more {
		margin-top: 1.6rem;
		text-align: center;
	}
</style>
