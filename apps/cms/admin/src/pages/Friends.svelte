<script lang="ts">
import type { Friend } from '@bakablog/contract';
import { onMount } from 'svelte';
import { flip } from 'svelte/animate';
import { api, describe } from '../lib/api.ts';
import { confirm, toast } from '../lib/state.svelte.ts';

let items = $state<Friend[] | null>(null);
let dialog = $state<HTMLDialogElement>();
let editing = $state<Friend | null>(null);
let form = $state({ name: '', url: '', avatarUrl: '', description: '', sort: 0 });
let busy = $state(false);

const sorted = (list: Friend[]) => [...list].sort((a, b) => a.sort - b.sort);

onMount(async () => {
	try {
		items = sorted((await api.friends()).items);
	} catch (error) {
		toast(describe(error), 'error');
	}
});

function open(friend: Friend | null) {
	editing = friend;
	form = friend
		? {
				name: friend.name,
				url: friend.url,
				avatarUrl: friend.avatarUrl ?? '',
				description: friend.description,
				sort: friend.sort,
			}
		: {
				name: '',
				url: 'https://',
				avatarUrl: '',
				description: '',
				sort: (items?.at(-1)?.sort ?? 0) + 10,
			};
	dialog?.showModal();
}

async function submit(event: SubmitEvent) {
	event.preventDefault();
	busy = true;
	const input = {
		name: form.name,
		url: form.url,
		avatarUrl: form.avatarUrl.trim() || null,
		description: form.description,
		sort: form.sort,
	};
	try {
		if (editing) {
			const saved = await api.updateFriend(editing.id, input);
			items = sorted((items ?? []).map((item) => (item.id === saved.id ? saved : item)));
		} else items = sorted([...(items ?? []), await api.createFriend(input)]);
		dialog?.close();
		toast('已保存。');
	} catch (error) {
		toast(describe(error), 'error');
	} finally {
		busy = false;
	}
}

async function remove(friend: Friend) {
	const ok = await confirm({
		title: `删除「${friend.name}」？`,
		body: '这条友链会从前台的友链页消失。',
		action: '删除',
		danger: true,
	});
	if (!ok) return;
	try {
		await api.deleteFriend(friend.id);
		items = (items ?? []).filter((item) => item.id !== friend.id);
	} catch (error) {
		toast(describe(error), 'error');
	}
}
</script>

<div class="page narrow">
	<header class="page-head">
		<h1>友链</h1>
		<p class="lede">朋友们的网站。</p>
		<div class="actions"><button class="btn primary" onclick={() => open(null)}>添加友链</button></div>
	</header>

	{#if !items}
		<p class="loading">正在读取…</p>
	{:else if items.length === 0}
		<p class="empty">还没有友链。添加一条，它会出现在前台的友链页。</p>
	{:else}
		<ul class="rows">
			{#each items as friend (friend.id)}
				<li class="row" animate:flip={{ duration: 280 }}>
					<span class="grow">
						<span class="title">{friend.name}</span>
						<span class="meta">{friend.description || new URL(friend.url).host}</span>
					</span>
					<span class="tools">
						<a class="btn quiet small" href={friend.url} target="_blank" rel="noreferrer">访问</a>
						<button class="btn quiet small" onclick={() => open(friend)}>修改</button>
						<button class="btn quiet small danger" onclick={() => remove(friend)}>删除</button>
					</span>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<dialog class="modal" bind:this={dialog}>
	<form class="modal-body form" onsubmit={submit}>
		<h2>{editing ? '修改友链' : '添加友链'}</h2>
		<div class="field">
			<label for="friend-name">名字</label>
			<input id="friend-name" class="input" bind:value={form.name} required maxlength="40" />
		</div>
		<div class="field">
			<label for="friend-url">网址</label>
			<input id="friend-url" class="input mono" type="url" bind:value={form.url} required />
		</div>
		<div class="field">
			<label for="friend-avatar">头像地址</label>
			<input id="friend-avatar" class="input mono" type="url" bind:value={form.avatarUrl} placeholder="可以不填" />
			<p class="hint">不填时前台用名字的第一个字代替。</p>
		</div>
		<div class="field">
			<label for="friend-description">一句话介绍</label>
			<input id="friend-description" class="input" bind:value={form.description} maxlength="120" />
		</div>
		<div class="field">
			<label for="friend-sort">排序</label>
			<input id="friend-sort" class="input num" type="number" step="1" bind:value={form.sort} required />
			<p class="hint">数字小的排在前面。</p>
		</div>
		<div class="modal-actions">
			<button type="button" class="btn" onclick={() => dialog?.close()}>取消</button>
			<button class="btn primary" disabled={busy}>{busy ? '正在保存…' : '保存'}</button>
		</div>
	</form>
</dialog>

<style>
	.grow {
		display: grid;
	}
	.row .meta {
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>
