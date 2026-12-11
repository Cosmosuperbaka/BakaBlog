<script lang="ts">
import type { Page, PageKey } from '@bakablog/contract';
import { onMount } from 'svelte';
import MarkdownEditor from '../components/MarkdownEditor.svelte';
import { api, describe } from '../lib/api.ts';
import { formatDateTime } from '../lib/format.ts';
import { guardLeave, toast } from '../lib/state.svelte.ts';

const { key }: { key: PageKey } = $props();
const names: Record<PageKey, string> = { about: '关于页' };

let page = $state<Page | null>(null);
let title = $state('');
let body = $state('');
let busy = $state(false);
const dirty = $derived(page !== null && (title !== page.title || body !== page.body));

onMount(() => {
	guardLeave(() => dirty);
	api
		.page(key)
		.then((result) => {
			page = result;
			title = result.title;
			body = result.body;
		})
		.catch((error) => toast(describe(error), 'error'));
	return () => guardLeave(null);
});

async function save() {
	if (busy || !dirty) return;
	busy = true;
	try {
		page = await api.updatePage(key, { title, body });
		title = page.title;
		body = page.body;
		toast('已保存。部署后前台才会更新。');
	} catch (error) {
		toast(describe(error), 'error');
	} finally {
		busy = false;
	}
}
function onKey(event: KeyboardEvent) {
	if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
		event.preventDefault();
		save();
	}
}
</script>

<svelte:window onkeydown={onKey} />

<div class="page">
	<header class="page-head">
		<h1>{names[key]}</h1>
		<p class="lede">{page ? `保存于 ${formatDateTime(page.updatedAt)}` : ''}</p>
		<div class="actions">
			<button class="btn primary" onclick={save} disabled={busy || !dirty}>{busy ? '正在保存…' : '保存'}</button>
		</div>
	</header>
	{#if !page}
		<p class="loading">正在读取…</p>
	{:else}
		<div class="form">
			<div class="field">
				<label for="page-title">页面标题</label>
				<input id="page-title" class="input" bind:value={title} maxlength="60" />
			</div>
			<MarkdownEditor bind:value={body} placeholder="用 Markdown 介绍一下自己和这个站。" />
		</div>
	{/if}
</div>
