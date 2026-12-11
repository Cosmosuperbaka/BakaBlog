<script lang="ts">
import type { Media } from '@bakablog/contract';
import { tick } from 'svelte';
import { describe } from '../lib/api.ts';
import { renderMarkdown } from '../lib/markdown.ts';
import { uploadMedia } from '../lib/media.svelte.ts';
import { toast } from '../lib/state.svelte.ts';
import MediaPicker from './MediaPicker.svelte';

let { value = $bindable(''), placeholder = '' }: { value: string; placeholder?: string } = $props();

type Mode = 'write' | 'split' | 'preview';
let mode = $state<Mode>(matchMedia('(min-width: 70em)').matches ? 'split' : 'write');
let textarea = $state<HTMLTextAreaElement>();
let picking = $state(false);
let uploading = $state(0);
let dragging = $state(false);

const html = $derived(mode === 'write' ? '' : renderMarkdown(value));
const words = $derived(value.replace(/\s/g, '').length);

async function insert(text: string) {
	const start = textarea?.selectionStart ?? value.length;
	const end = textarea?.selectionEnd ?? value.length;
	value = value.slice(0, start) + text + value.slice(end);
	await tick();
	textarea?.focus();
	textarea?.setSelectionRange(start + text.length, start + text.length);
}
const imageMarkdown = (media: Media) => `![](${media.path})\n`;

async function uploadAll(files: Iterable<File>) {
	for (const file of files) {
		if (!file.type.startsWith('image/')) continue;
		uploading++;
		try {
			await insert(imageMarkdown(await uploadMedia(file)));
		} catch (error) {
			toast(describe(error), 'error');
		} finally {
			uploading--;
		}
	}
}
function onPaste(event: ClipboardEvent) {
	const files = [...(event.clipboardData?.files ?? [])];
	if (files.some((file) => file.type.startsWith('image/'))) {
		event.preventDefault();
		uploadAll(files);
	}
}
function onDrop(event: DragEvent) {
	dragging = false;
	const files = [...(event.dataTransfer?.files ?? [])];
	if (files.length) {
		event.preventDefault();
		uploadAll(files);
	}
}
// Tab 在正文里输入缩进，而不是把焦点带走。
function onKey(event: KeyboardEvent) {
	if (event.key === 'Tab' && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
		event.preventDefault();
		insert('\t');
	}
}
</script>

<div class="editor">
	<div class="bar">
		<div class="segmented" role="group" aria-label="编辑视图">
			<button type="button" aria-pressed={mode === 'write'} onclick={() => (mode = 'write')}>写作</button>
			<button type="button" class="wide-only" aria-pressed={mode === 'split'} onclick={() => (mode = 'split')}>并排</button>
			<button type="button" aria-pressed={mode === 'preview'} onclick={() => (mode = 'preview')}>预览</button>
		</div>
		<button type="button" class="btn quiet small" onclick={() => (picking = true)}>插入图片</button>
		{#if uploading}<span class="soft small loading-inline">正在上传图片…</span>{/if}
		<span class="soft small count num">{words} 字</span>
	</div>
	<div class="panes" data-mode={mode}>
		{#if mode !== 'preview'}
			<textarea
				bind:this={textarea}
				bind:value
				class="write"
				class:dragging
				{placeholder}
				spellcheck="false"
				onpaste={onPaste}
				onkeydown={onKey}
				ondragover={(event) => {
					event.preventDefault();
					dragging = true;
				}}
				ondragleave={() => (dragging = false)}
				ondrop={onDrop}
				aria-label="正文，Markdown 格式"
			></textarea>
		{/if}
		{#if mode !== 'write'}
			<div class="preview prose">
				{#if value.trim()}
					<!-- eslint-disable-next-line svelte/no-at-html-tags 渲染结果已净化 -->
					{@html html}
				{:else}
					<p class="soft kai">这里会显示预览。</p>
				{/if}
			</div>
		{/if}
	</div>
</div>

<MediaPicker bind:open={picking} onpick={(media) => insert(imageMarkdown(media))} />

<style>
	.editor {
		border: 1px solid var(--rule);
		border-radius: 8px;
		background: var(--paper-raised);
		overflow: hidden;
		transition: border-color var(--fast) ease;
	}
	.editor:focus-within {
		border-color: var(--ink-soft);
	}
	.bar {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.4rem 0.6rem;
		border-bottom: 1px solid var(--rule);
		background: var(--paper);
	}
	.count {
		margin-left: auto;
	}
	.loading-inline {
		animation: breathe 1.4s ease-in-out infinite;
	}
	.panes {
		display: grid;
		min-height: 60dvh;
	}
	.panes[data-mode='split'] {
		grid-template-columns: 1fr 1fr;
	}
	.write {
		border: 0;
		outline: 0;
		resize: none;
		background: none;
		padding: 1.2rem 1.4rem;
		line-height: 1.9;
		min-height: 60dvh;
		field-sizing: content;
		tab-size: 4;
		transition: background-color var(--fast) ease;
	}
	.write.dragging {
		background: color-mix(in srgb, var(--tech) 10%, transparent);
	}
	.preview {
		padding: 1.2rem 1.4rem;
		min-width: 0;
	}
	.panes[data-mode='split'] .preview {
		border-left: 1px solid var(--rule);
		max-height: 80dvh;
		overflow-y: auto;
	}
	.panes[data-mode='split'] .write {
		max-height: 80dvh;
		field-sizing: fixed;
		overflow-y: auto;
	}
	@media (max-width: 70em) {
		.wide-only {
			display: none;
		}
		.panes[data-mode='split'] {
			grid-template-columns: 1fr;
		}
	}
</style>
