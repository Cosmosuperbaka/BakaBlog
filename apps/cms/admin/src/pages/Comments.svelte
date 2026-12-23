<script lang="ts">
import { type AdminComment, type CommentStatus, commentListQuerySchema } from '@bakablog/contract';
import Ban from '@lucide/svelte/icons/ban';
import Check from '@lucide/svelte/icons/check';
import RefreshCw from '@lucide/svelte/icons/refresh-cw';
import Trash2 from '@lucide/svelte/icons/trash-2';
import { onMount, tick } from 'svelte';
import CommentItem from '../components/comments/CommentItem.svelte';
import Feedback from '../components/Feedback.svelte';
import Pager from '../components/Pager.svelte';
import PageHead from '../components/shell/PageHead.svelte';
import Button from '../components/ui/Button.svelte';
import Checkbox from '../components/ui/Checkbox.svelte';
import Count from '../components/ui/Count.svelte';
import EmptyState from '../components/ui/EmptyState.svelte';
import List from '../components/ui/List.svelte';
import { fold } from '../components/ui/motion.ts';
import Notice from '../components/ui/Notice.svelte';
import { ask, toast } from '../components/ui/overlays.svelte.ts';
import Panel from '../components/ui/Panel.svelte';
import Segmented from '../components/ui/Segmented.svelte';
import Select from '../components/ui/Select.svelte';
import Skeleton from '../components/ui/Skeleton.svelte';
import { admin, api } from '../lib/app.ts';
import { canReply, comments } from '../lib/comments.svelte.ts';
import { guardUnsaved } from '../lib/leave-guard.svelte.ts';
import { listAddress } from '../lib/list-address.svelte.ts';

const model = comments(api, admin.summary);
const { list, action } = model;
guardUnsaved(() => model.unsent);
// 打开就是待审：这一页最常做的事是把新留言过一遍。
const start = listAddress(admin, list, commentListQuerySchema, {
	status: 'pending',
	postId: undefined,
	guestbook: undefined,
});

let listElement = $state<HTMLElement>();
let current = $state(0);

onMount(() => {
	void model.open(start);
	if (!admin.summary.task.busy) void admin.summary.load();
});

const statusOptions = $derived([
	{ value: undefined, label: '全部' },
	{ value: 'pending' as const, label: '待审', count: admin.summary.stats?.pendingComments },
	{ value: 'approved' as const, label: '已通过' },
	{ value: 'spam' as const, label: '已拒绝' },
]);
const ownerOptions = [
	{ value: 'all' as const, label: '全部来源' },
	{ value: 'guestbook' as const, label: '留言板' },
	{ value: 'post' as const, label: '某篇文章' },
];
const titleOf = {
	pending: '待审的留言',
	approved: '已通过的留言',
	spam: '已拒绝的留言',
} as const;
const heading = $derived(list.filters.status ? titleOf[list.filters.status] : '全部留言');
const resultText = $derived(
	model.result &&
		`${{ deleted: '已删除', approved: '已通过', spam: '已拒绝' }[model.result.kind]} ${model.result.count} 条${model.result.kind === 'deleted' ? '（含回复）' : ''}`,
);
const everyone = $derived(model.everyone);
const some = $derived(model.selected.length > 0 && !everyone);
const warning = '删除后无法恢复，这条留言下的回复也会一并删除。';

/** 正在淡出的那条已经不算在列表里（退场的元素带着 inert）。 */
function rows() {
	return [...(listElement?.querySelectorAll<HTMLElement>('li[data-comment]:not([inert])') ?? [])];
}
function focusAt(index: number) {
	const all = rows();
	const target = all[Math.min(Math.max(index, 0), all.length - 1)];
	if (!target) return;
	current = rows().indexOf(target);
	target.focus();
	target.scrollIntoView({ block: 'nearest' });
}
/** 处理完一条，焦点留在原位，键盘可以接着往下过。 */
async function keepPlace<T>(job: () => Promise<T>) {
	const index = current;
	const hadFocus =
		!document.activeElement ||
		document.activeElement === document.body ||
		listElement?.contains(document.activeElement);
	const result = await job();
	await tick();
	if (hadFocus) focusAt(index);
	return result;
}

async function moderate(item: AdminComment, status: CommentStatus) {
	if (item.status === status) return;
	const done = await keepPlace(() => model.moderate(item.id, status));
	if (done) toast({ approved: '已通过', spam: '已拒绝', pending: '已退回待审' }[status]);
}
async function remove(item: AdminComment) {
	const confirmed = await ask({
		title: `删除「${item.nickname}」的这条留言？`,
		message: warning,
		confirm: '永久删除',
		danger: true,
	});
	if (confirmed) await keepPlace(() => model.remove(item.id));
}
async function spamSource(item: AdminComment) {
	const confirmed = await ask({
		title: '拒绝来自同一来源的全部待审留言？',
		message: '这条留言的发送者在待审里的其余留言会一起标为已拒绝，不会删除。',
		confirm: '全部拒绝',
		danger: true,
	});
	if (confirmed) await keepPlace(() => model.spamSource(item.id));
}
async function removeSelected() {
	const selection = model.selected;
	const count = selection.length;
	const confirmed = await ask({
		title: `删除选中的 ${count} 条留言？`,
		message: warning,
		confirm: '永久删除',
		danger: true,
	});
	if (confirmed && model.selected === selection) await model.remove();
}
function focusIn(event: FocusEvent) {
	const target = event.target as HTMLElement;
	if (target.matches('li[data-comment]')) current = rows().indexOf(target);
}
function key(event: KeyboardEvent) {
	if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
	const target = event.target as HTMLElement;
	// 只有焦点落在留言本身时才当作快捷键；按钮、输入框里照常打字与回车。
	if (!target.matches('li[data-comment]')) {
		// 刚进来、刚翻过页，焦点还没落到哪一条：J 与 K 直接到开头那条。
		if (/^[jk]$/i.test(event.key) && (target === listElement || target.matches('body, h1'))) {
			event.preventDefault();
			focusAt(0);
		}
		return;
	}
	const index = rows().indexOf(target);
	const item = list.items[index];
	if (!item || model.locked) return;
	const pressed = event.key.toLowerCase();
	const handled = ['j', 'k', 'arrowdown', 'arrowup', 'a', 'r', 'u', 'd', 'e', 'x', ' '];
	if (!handled.includes(pressed)) return;
	event.preventDefault();
	if (pressed === 'j' || pressed === 'arrowdown') focusAt(index + 1);
	else if (pressed === 'k' || pressed === 'arrowup') focusAt(index - 1);
	else if (pressed === 'a') void moderate(item, 'approved');
	else if (pressed === 'r') void moderate(item, 'spam');
	else if (pressed === 'u') void moderate(item, 'pending');
	else if (pressed === 'd') void remove(item);
	else if (pressed === 'e' && canReply(item)) model.startReply(item.id);
	else if (pressed === 'x' || pressed === ' ')
		model.select(item.id, !model.selected.includes(item.id));
}
</script>

<svelte:window onkeydown={key} />

{#snippet pages()}
	<Pager
		{list}
		top={listElement}
		go={(page) => {
			current = 0;
			return model.go(page);
		}}
	/>
{/snippet}

<PageHead title="留言">
	{#snippet actions()}<Button variant="ghost" icon={RefreshCw} busy={list.busy} onclick={model.refresh}>刷新</Button>{/snippet}
</PageHead>

<div class="page enter">
	<div class="filters">
		<Segmented
			label="按状态筛选"
			options={statusOptions}
			bind:value={list.filters.status}
			onchange={model.apply}
		/>
		<div class="where">
			<div class="owner"><Select size="sm" aria-label="按来源筛选" options={ownerOptions} bind:value={model.owner} onchange={model.apply} /></div>
			{#if model.owner === 'post'}
				<div class="post appear"><Select size="sm" aria-label="选择文章" name="postId" placeholder="全部文章" options={model.posts} bind:value={() => model.postId || undefined, (next) => (model.postId = next ?? '')} onchange={model.apply} /></div>
			{/if}
		</div>
	</div>

	{#if resultText}<Notice tone="ok">{resultText}</Notice>{/if}
	<Feedback task={action} quiet />

	<Panel title={heading} description={list.total ? `共 ${list.total} 条` : undefined} footer={list.pages > 1 ? pages : undefined} flush>
		{#snippet actions()}
			{#if list.items.length > 0}<p class="keys" aria-label="键盘操作">
				<kbd>J</kbd><kbd>K</kbd> 上下 <kbd>A</kbd> 通过 <kbd>R</kbd> 拒绝 <kbd>E</kbd> 回复 <kbd>D</kbd> 删除 <kbd>X</kbd> 选择
			</p>{/if}
		{/snippet}

		{#if list.items.length > 0}
			<div class="bar" transition:fold>
				<Checkbox
					aria-label="选择本页全部留言"
					checked={everyone}
					disabled={model.locked}
					indeterminate={some}
					onchange={(event) => model.selectAll(event.currentTarget.checked)}
				/>
				{#if model.selected.length}
					<span class="count">已选 <Count value={model.selected.length} /> 条</span>
					<div class="batch appear">
						<Button size="sm" variant="primary" icon={Check} disabled={model.locked} onclick={model.approve}>批量通过</Button>
						<Button size="sm" icon={Ban} disabled={model.locked} onclick={model.reject}>批量拒绝</Button>
						<Button size="sm" danger icon={Trash2} disabled={model.locked} onclick={removeSelected}>批量删除</Button>
					</div>
				{:else if list.busy}
					<span class="count dim appear" role="status">正在载入，暂时不能选择</span>
				{:else}
					<span class="count dim appear">全选本页</span>
				{/if}
			</div>
		{/if}

		<div class="list" bind:this={listElement} tabindex="-1" role="group" aria-label={`第 ${list.page} 页`} onfocusin={focusIn}>
			<Feedback task={list} quiet retry={() => list.retry()} />
			{#if list.items.length > 0}
				<List label="留言" busy={list.busy}>
					{#each list.items as item, index (item.id)}
						<CommentItem
							{item}
							showStatus={!list.filters.status}
							{model}
							current={index === Math.min(current, list.items.length - 1)}
							remove={() => remove(item)}
							spamSource={() => spamSource(item)}
							moderate={(status) => moderate(item, status)}
						/>
					{/each}
				</List>
			{:else if !list.applied || list.busy}
				<div class="pad"><Skeleton rows={4} /></div>
			{:else if !list.error}
				{#if list.applied.status === 'pending'}
					<EmptyState title="没有待审的留言" description="读者留言之后会先出现在这里，通过了才会显示在前台。">
						{#snippet actions()}<Button size="sm" onclick={() => { list.filters.status = undefined; void model.apply(); }}>看看全部留言</Button>{/snippet}
					</EmptyState>
				{:else}
					<EmptyState title="这里还没有留言" description="换一个状态或来源试试，等有人留言就会出现在这里。" />
				{/if}
			{/if}
		</div>
	</Panel>
</div>

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: var(--s-4);
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--s-3) var(--s-4);
	}
	.where {
		display: flex;
		flex-wrap: wrap;
		gap: var(--s-2);
		margin-inline-end: auto;
	}
	.owner {
		inline-size: 9rem;
	}
	.post {
		inline-size: 16rem;
	}
	.keys {
		margin: 0;
		color: var(--ink-soft);
		font-size: var(--fs--2);
		line-height: 2;
	}
	kbd {
		display: inline-block;
		min-inline-size: 1.4rem;
		margin-inline: 0.15rem 0.25rem;
		padding: 0 0.3rem;
		border: 1px solid var(--ink);
		border-block-end-width: 2px;
		background-color: var(--paper-hi);
		color: var(--ink);
		font-family: var(--f-mono);
		font-size: 0.7rem;
		line-height: 1.35;
		text-align: center;
	}
	.bar {
		display: flex;
		align-items: center;
		gap: var(--s-2);
		padding: var(--s-2) var(--s-5);
		border-block-end: 1px solid var(--line);
		background-color: color-mix(in oklab, var(--paper-lo) 55%, transparent);
	}
	.count {
		margin-inline-start: var(--s-2);
		font-size: var(--fs--1);
	}
	.dim {
		color: var(--ink-faint);
	}
	.batch {
		display: flex;
		flex-wrap: wrap;
		gap: var(--s-2);
		margin-inline-start: auto;
	}
	.list {
		outline: none;
	}
	.pad {
		padding: var(--s-4) var(--s-5);
	}
	@media (width < 64rem) {
		.keys {
			display: none;
		}
	}
</style>
