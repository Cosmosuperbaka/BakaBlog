<script lang="ts">
import { type Friend, type FriendApplication, limits } from '@bakablog/contract';
import ArrowDown from '@lucide/svelte/icons/arrow-down';
import ArrowUp from '@lucide/svelte/icons/arrow-up';
import { onMount, tick, untrack } from 'svelte';
import Feedback from '../components/Feedback.svelte';
import ApplicationCard from '../components/friends/ApplicationCard.svelte';
import OptionalText from '../components/OptionalText.svelte';
import PageHead from '../components/shell/PageHead.svelte';
import Button from '../components/ui/Button.svelte';
import Count from '../components/ui/Count.svelte';
import Dialog from '../components/ui/Dialog.svelte';
import EmptyState from '../components/ui/EmptyState.svelte';
import Field from '../components/ui/Field.svelte';
import Input from '../components/ui/Input.svelte';
import { flow, fold, leave } from '../components/ui/motion.ts';
import Notice from '../components/ui/Notice.svelte';
import { ask, toast } from '../components/ui/overlays.svelte.ts';
import Skeleton from '../components/ui/Skeleton.svelte';
import Table from '../components/ui/Table.svelte';
import { admin, api } from '../lib/app.ts';
import { friends } from '../lib/friends.svelte.ts';
import { guardUnsaved } from '../lib/leave-guard.svelte.ts';

const model = friends(api, admin.summary);
const { list, edit, order, applications, review } = model;
const errors = $derived(edit.action.fields);
let loaded = $state(false);
let open = $state(false);

onMount(() => {
	void Promise.all([list.load(), applications.load()]).then(() => (loaded = true));
});

/**
 * 表单与打开时不同就算有未保存的输入。表单每次换成新的一份就重记基线；排序由列表的上移、下移决定，不算输入。
 * 关掉对话框不清输入：误按 Esc 之后再打开，刚填的还在。
 */
const fingerprint = (form: typeof edit.form) => JSON.stringify({ ...form, sort: 0 });
let baseline = '';
$effect(() => {
	const form = edit.form;
	untrack(() => (baseline = fingerprint(form)));
});
const dirty = () => fingerprint(edit.form) !== baseline;
guardUnsaved(dirty);

async function show(item: Friend | null) {
	if ((item?.id ?? null) !== edit.id) {
		const discard =
			!dirty() ||
			(await ask({
				title: '丢弃没保存的输入？',
				message: '上一次填到一半的内容还在，换一条之后不会保留。',
				confirm: '丢弃',
				danger: true,
			}));
		if (!discard) return;
		if (item) edit.edit(item);
		else edit.reset();
	} else if (item && !dirty()) edit.edit(item);
	open = true;
}
async function save() {
	const creating = !edit.id;
	// 新加的排在最后，之后用上移、下移调整。
	if (creating) edit.form.sort = order.nextSort;
	if (await edit.save()) {
		open = false;
		toast(creating ? '已添加' : '已保存');
	}
}
async function remove(item: Friend) {
	const confirmed = await ask({
		title: `删除友链「${item.name}」？`,
		message: '删除后不能恢复，前台下次构建后不再显示。',
		confirm: '删除',
		danger: true,
	});
	if (confirmed && (await edit.remove(item.id))) toast('已删除');
}
/** 换位后行会重新排列，键盘焦点跟着那一项走，连续按才能一路移下去。 */
async function shift(id: string, index: number, delta: -1 | 1) {
	if (!(await order.move(index, delta))) return;
	await tick();
	const pick = (name: string) =>
		document.querySelector<HTMLButtonElement>(`button[data-move="${id}:${name}"]:not(:disabled)`);
	(pick(delta < 0 ? 'up' : 'down') ?? pick(delta < 0 ? 'down' : 'up'))?.focus();
}
async function approve(item: FriendApplication) {
	if (await model.approve(item)) toast(`已通过「${item.name}」，排在友链最后`);
}
async function reject(item: FriendApplication) {
	const confirmed = await ask({
		title: `拒绝「${item.name}」的申请？`,
		message: '这条申请会被删掉，不会通知对方。',
		confirm: '拒绝',
		danger: true,
	});
	if (confirmed && (await model.reject(item))) toast('已拒绝');
}
const host = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '');
</script>

<PageHead title="友链">
	{#snippet actions()}<Button onclick={() => show(null)}>手动添加</Button>{/snippet}
</PageHead>

<Feedback task={applications} quiet retry={() => applications.load()} />
<Feedback task={review} quiet />

{#if applications.items.length}
	<section class="block" aria-labelledby="pending-title" out:fold>
		<h2 id="pending-title">待审核 <span class="latin red"><Count value={applications.items.length} /></span></h2>
		<div class="cards" {@attach flow}>
			{#each applications.items as item (item.id)}
				<ApplicationCard {item} busy={model.busy === item.id} locked={review.busy} approve={() => approve(item)} reject={() => reject(item)} />
			{/each}
		</div>
	</section>
{/if}

<section class="block" aria-labelledby="friends-title">
	<h2 id="friends-title">已添加 {#if loaded}<span class="latin soft"><Count value={list.items.length} /></span>{/if}</h2>
	<Feedback task={list} quiet retry={() => list.load()} />
	{#if !open}
		{#if edit.versionConflict}{@render conflict()}{:else}<Feedback task={edit.action} quiet />{/if}
	{/if}
	{#if !loaded}
		<Skeleton rows={4} label="正在读取友链" />
	{:else if list.items.length}
		<Table caption="友链" busy={list.busy || edit.action.busy}>
			{#snippet head()}
				<tr>
					<th scope="col">名称与地址</th>
					<th scope="col">简介</th>
					<th scope="col"><span class="sr-only">操作</span></th>
				</tr>
			{/snippet}
			{#each list.items as item, index (item.id)}
				{@const up = order.blocked(index, -1)}
				{@const down = order.blocked(index, 1)}
				<tr out:leave>
					<td>
						<div class="who">
							<span class="avatar" aria-hidden="true">{[...item.name][0]}</span>
							<strong>{item.name}</strong>
							<a class="url" href={item.url} target="_blank" rel="noopener noreferrer">{host(item.url)}</a>
						</div>
					</td>
					<td class="desc">{item.description}</td>
					<td class="actions">
						<Button variant="ghost" size="sm" icon={ArrowUp} label={up ?? `上移「${item.name}」`} disabled={up !== undefined || edit.action.busy || list.busy} data-move={`${item.id}:up`} onclick={() => shift(item.id, index, -1)} />
						<Button variant="ghost" size="sm" icon={ArrowDown} label={down ?? `下移「${item.name}」`} disabled={down !== undefined || edit.action.busy || list.busy} data-move={`${item.id}:down`} onclick={() => shift(item.id, index, 1)} />
						<Button variant="ghost" size="sm" aria-label={`编辑「${item.name}」`} disabled={edit.action.busy} onclick={() => show(item)}>编辑</Button>
						<Button variant="ghost" size="sm" danger aria-label={`删除「${item.name}」`} disabled={edit.action.busy} onclick={() => remove(item)}>删除</Button>
					</td>
				</tr>
			{/each}
		</Table>
	{:else if !list.error}
		<EmptyState title="还没有友链" description="读者在前台友链页提交申请，通过之后会出现在这里；也可以自己先添上几位。" />
	{/if}
</section>

{#snippet conflict()}
	{#if edit.versionConflict}
		<Notice tone="warn" title="这条友链在别处被改过">
			{edit.versionConflict.message}
			{#snippet actions()}<Button size="sm" busy={edit.action.busy} onclick={() => edit.versionConflict?.reload()}>重新载入</Button>{/snippet}
		</Notice>
	{/if}
{/snippet}

<Dialog bind:open title={edit.id ? '编辑友链' : '添加友链'} busy={edit.action.busy}>
	<form id="friend-form" class="form" novalidate onsubmit={(event) => { event.preventDefault(); void save(); }}>
		{#if edit.versionConflict}{@render conflict()}{:else}<Feedback task={edit.action} quiet inline />{/if}
		<Field label="名称" required error={errors.name}><Input name="name" bind:value={edit.form.name} /></Field>
		<Field label="地址" required error={errors.url}><Input name="url" type="url" placeholder="https://" bind:value={edit.form.url} /></Field>
		<OptionalText name="avatarUrl" label="头像地址" placeholder="https://" hint="可不填，前台用名单里的序号代替。" error={errors.avatarUrl} bind:value={edit.form.avatarUrl} />
		<Field label="简介" hint={`最多 ${limits.friendDescription} 字。`} error={errors.description}><Input name="description" bind:value={edit.form.description} /></Field>
	</form>
	{#snippet actions()}
		<Button variant="ghost" disabled={edit.action.busy} onclick={() => { edit.reset(); open = false; }}>取消</Button>
		<Button type="submit" form="friend-form" variant="primary" busy={edit.action.busy}>{edit.id ? '保存' : '添加'}</Button>
	{/snippet}
</Dialog>

<style>
	.block:not(:last-of-type) {
		margin-block-end: var(--s-7);
	}
	h2 {
		margin-block-end: var(--s-4);
		font-size: var(--fs-2);
	}
	.red {
		color: var(--red);
	}
	.soft {
		color: var(--ink-soft);
		font-weight: 400;
	}
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr));
		gap: var(--s-4);
	}
	/* 与前台的友链一样：头像在左，名称压着域名。 */
	.who {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		column-gap: 0.875rem;
		align-items: center;
		min-inline-size: 13rem;
	}
	.who strong {
		align-self: end;
		font-size: var(--fs-1);
		line-height: 1.4;
	}
	.avatar {
		display: grid;
		grid-row: 1 / 3;
		place-items: center;
		inline-size: 2.5rem;
		block-size: 2.5rem;
		border: 1px solid var(--ink);
		border-radius: 50%;
		background-color: var(--paper-lo);
		font-family: var(--f-black);
		font-weight: 900;
	}
	.url {
		align-self: start;
		justify-self: start;
		font-family: var(--f-mono);
		font-size: var(--fs--2);
		overflow-wrap: anywhere;
	}
	.desc {
		inline-size: 60%;
	}
	.form {
		display: grid;
		gap: var(--s-4);
	}
</style>
