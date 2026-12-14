<script lang="ts">
import type { CommentListItem } from '@bakablog/contract';
import Ban from '@lucide/svelte/icons/ban';
import Check from '@lucide/svelte/icons/check';
import CornerDownRight from '@lucide/svelte/icons/corner-down-right';
import Reply from '@lucide/svelte/icons/reply';
import Send from '@lucide/svelte/icons/send';
import Trash2 from '@lucide/svelte/icons/trash-2';
import Undo2 from '@lucide/svelte/icons/undo-2';
import { editPath } from '../../lib/admin.svelte.ts';
import { canReply, type comments } from '../../lib/comments.svelte.ts';
import { fullTime, when } from '../time.ts';
import Badge from '../ui/Badge.svelte';
import Button from '../ui/Button.svelte';
import Checkbox from '../ui/Checkbox.svelte';
import Field from '../ui/Field.svelte';
import Textarea from '../ui/Textarea.svelte';

/**
 * 审核页的一条留言。键盘由外面的列表统一接管（J/K、A、R、D…），
 * 这里只负责呈现、行内按钮与站主回复的编辑框。
 */
let {
	item,
	model,
	current,
	showStatus,
	remove,
	spamSource,
	moderate,
}: {
	item: CommentListItem;
	model: ReturnType<typeof comments>;
	/** 已按状态筛选时，状态徽标是多余的。 */
	showStatus: boolean;
	/** 键盘焦点所在的那一条（roving tabindex）。 */
	current: boolean;
	remove: () => void;
	spamSource: () => void;
	moderate: (status: 'approved' | 'spam' | 'pending') => void;
} = $props();

const statusMeta = {
	pending: { label: '待审', tone: 'warn' },
	approved: { label: '已通过', tone: 'ok' },
	spam: { label: '已拒绝', tone: 'danger' },
} as const;
const tones = ['info', 'ok', 'warn', 'danger'] as const;
// 昵称首字落在哪一种颜料上：同一个人在列表里始终同色。
const tone = $derived(
	tones[
		[...item.nickname].reduce((sum, char) => sum + (char.codePointAt(0) ?? 0), 0) % tones.length
	],
);
const replying = $derived(model.replyTo === item.id);
const busy = $derived(model.locked);
const selected = $derived(model.selected.includes(item.id));
let editor = $state<HTMLTextAreaElement>();
// 展开回复时把光标放进去，省一次点击。
$effect(() => {
	if (replying) editor?.focus();
});
const reason = $derived(replying ? model.action.fields.body : undefined);

function send(event: KeyboardEvent) {
	if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
		event.preventDefault();
		void model.reply();
	} else if (event.key === 'Escape') {
		event.stopPropagation();
		model.startReply(null);
	}
}
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<li
	class={['comment', item.status, selected && 'selected']}
	data-comment={item.id}
	tabindex={current ? 0 : -1}
	aria-label={`${item.nickname}的留言，${statusMeta[item.status].label}`}
>
	<div class="pick"><Checkbox aria-label={`选择${item.nickname}的留言`} checked={selected} disabled={busy} onchange={(event) => model.select(item.id, event.currentTarget.checked)} /></div>
	<span class={['avatar', tone]} aria-hidden="true">{[...item.nickname][0]}</span>
	<div class="main">
		<header class="who">
			{#if item.floor !== null && !item.parentId}<span class="floor" aria-label={`第 ${item.floor} 楼`}>{item.floor}</span>{/if}
			<strong class="name">{item.nickname}</strong>
			{#if item.isOwner}<Badge tone="info">站主</Badge>{/if}
			{#if showStatus}<Badge tone={statusMeta[item.status].tone} dot>{statusMeta[item.status].label}</Badge>{/if}
			{#if item.website}<a class="site" href={item.website} target="_blank" rel="noopener noreferrer nofollow">{item.website.replace(/^https?:\/\//, '')}</a>{/if}
			<time class="when" datetime={item.createdAt} title={fullTime(item.createdAt)}>{when(item.createdAt)}</time>
		</header>
		<p class="where">
			{#if item.postId}
				<span>在</span>
				{#if item.postStatus === 'trashed'}
					<span class="trashed" title="这篇文章在回收站里，恢复之后才能打开">{item.postTitle ? `《${item.postTitle}》` : '某篇文章'}（回收站）</span>
				{:else}
					<a href={editPath(item.postId)}>{item.postTitle ? `《${item.postTitle}》` : '某篇文章'}</a>
				{/if}
			{:else}
				<span>留言板</span>
			{/if}
			{#if item.parentId}
				<span class="in"><CornerDownRight size={13} strokeWidth={1.7} aria-hidden="true" />回复{item.parentNickname ? `「${item.parentNickname}」` : '上一条留言'}{#if item.floor !== null}，第 {item.floor} 楼{/if}</span>
			{/if}
		</p>
		<p class="body">{item.body}</p>

		<div class="acts">
			{#if item.status !== 'approved'}
				<Button size="sm" variant={item.status === 'pending' ? 'primary' : 'secondary'} icon={Check} disabled={busy} onclick={() => moderate('approved')}>通过</Button>
			{/if}
			{#if item.status !== 'spam'}
				<Button size="sm" icon={Ban} disabled={busy} onclick={() => moderate('spam')}>拒绝</Button>
			{/if}
			{#if canReply(item)}
				<Button size="sm" icon={Reply} disabled={busy} onclick={() => model.startReply(replying ? null : item.id)}>回复</Button>
			{/if}
			{#if item.status !== 'pending'}
				<Button size="sm" variant="ghost" icon={Undo2} disabled={busy} onclick={() => moderate('pending')}>退回待审</Button>
			{/if}
			<span class="gap"></span>
			{#if item.canSpamSource}
				<Button size="sm" variant="ghost" disabled={busy} onclick={spamSource}>同来源全部拒绝</Button>
			{/if}
			<Button size="sm" variant="ghost" danger icon={Trash2} label="删除这条留言（含回复）" disabled={busy} onclick={remove} />
		</div>

		{#if replying}
			<div class="reply">
				<Field label="以站主身份回复" hint="Ctrl + Enter 发送，Esc 取消" error={reason}>
					<Textarea name="body" rows={3} bind:element={editor} bind:value={model.body} onkeydown={send} />
				</Field>
				<div class="send">
					<Button size="sm" variant="ghost" disabled={busy} onclick={() => model.startReply(null)}>取消</Button>
					<Button size="sm" variant="primary" icon={Send} busy={busy} onclick={() => model.reply()}>发送回复</Button>
				</div>
			</div>
		{/if}
	</div>
</li>

<style>
	.comment {
		position: relative;
		display: grid;
		grid-template-columns: auto auto minmax(0, 1fr);
		gap: var(--s-3);
		padding: var(--s-4) var(--s-5);
		border-block-end: 1px solid var(--line);
		transition: background-color var(--t-1) var(--ease-out);
	}
	.comment:last-child {
		border-block-end: 0;
	}
	/* 左缘一条细线说明状态：待审是藤黄，朱砂留给被拒绝的。 */
	.comment::before {
		content: "";
		position: absolute;
		inset-block: 0;
		inset-inline-start: 0;
		inline-size: 3px;
		background-color: transparent;
		transition: background-color var(--t-2) var(--ease-out);
	}
	.pending::before {
		background-color: var(--gamboge);
	}
	.comment:hover {
		background-color: color-mix(in oklab, var(--paper-lo) 60%, transparent);
	}
	.selected,
	.selected:hover {
		background-color: var(--tint-selected);
	}
	.comment:focus {
		outline: 0;
	}
	.comment:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: -2px;
	}
	.spam .body,
	.spam .avatar {
		color: var(--ink-faint);
	}
	.pick {
		padding-block-start: 0.35rem;
	}
	.avatar {
		--tone: var(--ultramarine);
		display: grid;
		place-items: center;
		inline-size: 2.25rem;
		block-size: 2.25rem;
		border: 1px solid color-mix(in oklab, var(--tone) 45%, transparent);
		border-radius: var(--r-seal);
		background-color: color-mix(in oklab, var(--tone) 12%, var(--paper-hi));
		color: var(--tone);
		font-family: var(--f-kai);
		font-size: var(--fs-1);
		line-height: 1;
	}
	.avatar.ok {
		--tone: var(--malachite);
	}
	.avatar.warn {
		--tone: var(--gamboge);
	}
	.avatar.danger {
		--tone: var(--cinnabar);
	}
	.spam .avatar {
		--tone: var(--ink-faint);
	}
	.main {
		display: grid;
		gap: 0.3rem;
		min-inline-size: 0;
	}
	.who {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem 0.6rem;
	}
	.name {
		font-weight: 600;
	}
	/* 楼号与前台一致：一枚金线圈出的数字。 */
	.floor {
		display: grid;
		place-items: center;
		box-sizing: border-box;
		min-inline-size: 1.6rem;
		block-size: 1.6rem;
		padding-inline: 0.3rem;
		border: 1px solid var(--gold-line);
		border-radius: var(--r-round);
		color: var(--ink);
		font-size: var(--fs--2);
		font-variant-numeric: tabular-nums;
		line-height: 1;
	}
	.trashed {
		color: var(--ink-faint);
		cursor: help;
	}
	.site {
		min-inline-size: 0;
		max-inline-size: 16rem;
		overflow: hidden;
		color: var(--ink-soft);
		font-size: var(--fs--1);
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.site:hover {
		color: var(--link);
	}
	.when {
		margin-inline-start: auto;
		color: var(--ink-soft);
		font-size: var(--fs--1);
		font-variant-numeric: tabular-nums;
	}
	.where {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.15rem 0.75rem;
		margin: 0;
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	.where a {
		color: var(--ink-soft);
		text-decoration: underline dotted color-mix(in oklab, var(--gamboge) 70%, transparent);
		text-underline-offset: 0.25em;
	}
	.where a:hover {
		color: var(--link);
	}
	.in {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
	}
	.body {
		margin: 0.2rem 0 0.35rem;
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}
	.acts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--s-2);
	}
	.gap {
		flex: 1;
	}
	.reply {
		display: grid;
		gap: var(--s-2);
		margin-block-start: var(--s-2);
		padding: var(--s-3) var(--s-4);
		border-inline-start: 2px solid var(--gold-line);
		background-color: color-mix(in oklab, var(--paper-hi) 60%, transparent);
	}
	.send {
		display: flex;
		justify-content: flex-end;
		gap: var(--s-2);
	}
	@media (width < 40rem) {
		.comment {
			grid-template-columns: auto minmax(0, 1fr);
			padding-inline: var(--s-4);
		}
		.avatar {
			display: none;
		}
	}
</style>
