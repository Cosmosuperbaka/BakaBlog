<script lang="ts">
import type { CommentListItem } from '@bakablog/contract';
import Ban from '@lucide/svelte/icons/ban';
import Check from '@lucide/svelte/icons/check';
import CornerDownRight from '@lucide/svelte/icons/corner-down-right';
import Reply from '@lucide/svelte/icons/reply';
import Send from '@lucide/svelte/icons/send';
import Trash2 from '@lucide/svelte/icons/trash-2';
import Undo2 from '@lucide/svelte/icons/undo-2';
import { tick } from 'svelte';
import { editPath } from '../../lib/admin.svelte.ts';
import { canReply, type comments } from '../../lib/comments.svelte.ts';
import Feedback from '../Feedback.svelte';
import { fullTime, when } from '../time.ts';
import Badge from '../ui/Badge.svelte';
import Button from '../ui/Button.svelte';
import Checkbox from '../ui/Checkbox.svelte';
import Field from '../ui/Field.svelte';
import { fold, leave } from '../ui/motion.ts';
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
const replying = $derived(model.replyTo === item.id);
const busy = $derived(model.locked);
const selected = $derived(model.selected.includes(item.id));
let row = $state<HTMLLIElement>();
let editor = $state<HTMLTextAreaElement>();
// 展开回复时把光标放进去，省一次点击。
$effect(() => {
	if (replying) editor?.focus();
});
/** 回复框收起后焦点回到这条留言，键盘可以接着往下过；已经转去别处的就不抢。 */
async function back() {
	await tick();
	const active = document.activeElement;
	if (!active || active === document.body || row?.contains(active))
		row?.focus({ preventScroll: true });
}
function close() {
	model.startReply(null);
	void back();
}
async function send() {
	if (await model.reply()) await back();
}
function key(event: KeyboardEvent) {
	// 输入法正在选字，这些键是给它的。
	if (event.isComposing) return;
	if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
		event.preventDefault();
		void send();
	} else if (event.key === 'Escape') {
		event.stopPropagation();
		close();
	}
}
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<li
	class={['comment', item.status, selected && 'selected']}
	data-comment={item.id}
	bind:this={row}
	tabindex={current ? 0 : -1}
	aria-label={`${item.nickname}的留言，${statusMeta[item.status].label}`}
	out:leave
>
	<div class="pick"><Checkbox aria-label={`选择${item.nickname}的留言`} checked={selected} disabled={busy} onchange={(event) => model.select(item.id, event.currentTarget.checked)} /></div>
	<span class="avatar" aria-hidden="true">{[...item.nickname][0]}</span>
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
				{#if item.postStatus === 'trashed'}
					<span class="trashed" title="这篇文章在回收站里，恢复之后才能打开">在{item.postTitle ? `《${item.postTitle}》` : '某篇文章'}（回收站）</span>
				{:else}
					<span>在<a href={editPath(item.postId)}>{item.postTitle ? `《${item.postTitle}》` : '某篇文章'}</a></span>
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
				<Button size="sm" icon={Reply} disabled={busy} onclick={() => (replying ? close() : model.startReply(item.id))}>{!replying && model.drafted(item.id) ? '接着回复' : '回复'}</Button>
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
			<div class="reply" transition:fold>
				<Field label="以站主身份回复" hint="Ctrl + Enter 发送；Esc 收起，写的字留着" error={model.sending.fields.body}>
					<Textarea name="body" rows={3} readonly={model.sending.busy} bind:element={editor} bind:value={model.body} onkeydown={key} />
				</Field>
				<Feedback task={model.sending} quiet inline />
				<div class="send">
					<Button size="sm" variant="ghost" disabled={model.sending.busy} onclick={close}>收起</Button>
					<Button size="sm" variant="primary" icon={Send} disabled={busy} busy={model.sending.busy} onclick={send}>发送回复</Button>
				</div>
			</div>
		{/if}
	</div>
</li>

<style>
	.comment {
		display: grid;
		grid-template-columns: auto auto minmax(0, 1fr);
		gap: var(--s-3);
		padding: var(--s-4) var(--s-5);
		border-block-end: 1px solid var(--line);
		transition: background-color var(--t-1) var(--ease-rise);
	}
	.comment:last-child {
		border-block-end: 0;
	}
	.comment:hover {
		background-color: color-mix(in oklab, var(--paper-lo) 60%, transparent);
	}
	.selected,
	.selected:hover {
		background-color: var(--red-wash);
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
		display: grid;
		place-items: center;
		inline-size: 2.5rem;
		block-size: 2.5rem;
		border: 1px solid currentColor;
		border-radius: 50%;
		background-color: var(--paper-lo);
		font-family: var(--f-black);
		font-weight: 900;
		line-height: 1;
		transition: color var(--t-2) var(--ease-rise);
	}
	.main {
		display: flex;
		flex-direction: column;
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
		border: 1px solid var(--line);
		border-radius: 999px;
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
		color: var(--ink);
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
		text-decoration: underline dotted color-mix(in oklab, var(--ochre) 70%, transparent);
		text-underline-offset: 0.25em;
	}
	.where a:hover {
		color: var(--ink);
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
		border-inline-start: 2px solid var(--line);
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
