<script lang="ts">
import type { AdminComment, CommentStatus } from '@bakablog/contract';
import Ban from '@lucide/svelte/icons/ban';
import Check from '@lucide/svelte/icons/check';
import RefreshCw from '@lucide/svelte/icons/refresh-cw';
import Trash2 from '@lucide/svelte/icons/trash-2';
import { onMount, tick } from 'svelte';
import CommentItem from '../components/comments/CommentItem.svelte';
import { commentContext } from '../components/comments/titles.svelte.ts';
import Feedback from '../components/Feedback.svelte';
import Pager from '../components/Pager.svelte';
import Button from '../components/ui/Button.svelte';
import Checkbox from '../components/ui/Checkbox.svelte';
import EmptyState from '../components/ui/EmptyState.svelte';
import List from '../components/ui/List.svelte';
import Notice from '../components/ui/Notice.svelte';
import { ask, toast } from '../components/ui/overlays.svelte.ts';
import Panel from '../components/ui/Panel.svelte';
import Segmented from '../components/ui/Segmented.svelte';
import Select from '../components/ui/Select.svelte';
import Skeleton from '../components/ui/Skeleton.svelte';
import { admin, api } from '../lib/app.ts';
import { comments } from '../lib/comments.svelte.ts';

const model = comments(api, admin.badge);
const { list, action } = model;
const context = commentContext(api);

let loaded = $state(false);
let listElement = $state<HTMLElement>();
let current = $state(0);

onMount(() => {
	// 打开就是待审：这一页最常做的事是把新留言过一遍。
	list.filters.status = 'pending';
	void model.apply().then(() => (loaded = true));
	void context.loadPosts();
	if (!admin.badge.task.busy) void admin.badge.load();
});
$effect(() => {
	void context.loadParents(list.items);
});

const statusOptions = $derived([
	{ value: undefined, label: '全部' },
	{ value: 'pending' as const, label: '待审', count: admin.badge.count },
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
const everyone = $derived(list.items.length > 0 && model.selected.length === list.items.length);
const some = $derived(model.selected.length > 0 && !everyone);
const warning = '删除后无法恢复，这条留言下的回复也会一并删除。';

function rows() {
	return [...(listElement?.querySelectorAll<HTMLElement>('li[data-comment]') ?? [])];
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
	const count = model.selected.length;
	const confirmed = await ask({
		title: `删除选中的 ${count} 条留言？`,
		message: warning,
		confirm: '永久删除',
		danger: true,
	});
	if (confirmed) await model.remove();
}
async function approveSelected() {
	await model.approve();
}
// 契约只有批量通过与批量删除；批量拒绝逐条提交，仍算同一次操作，防止重复点击。
async function rejectSelected() {
	const ids = [...model.selected];
	const done = await action.run(async () => {
		for (const id of ids) await api.commentStatus(id, { status: 'spam' });
		model.selected = [];
		await Promise.all([list.load(), admin.badge.load()]);
	});
	if (done) toast(`已拒绝 ${ids.length} 条`);
}

function focusIn(event: FocusEvent) {
	const target = event.target as HTMLElement;
	if (target.matches('li[data-comment]')) current = rows().indexOf(target);
}
function key(event: KeyboardEvent) {
	const target = event.target as HTMLElement;
	// 只有焦点落在留言本身时才当作快捷键；按钮、输入框里照常打字与回车。
	if (!target.matches('li[data-comment]') || event.altKey || event.ctrlKey || event.metaKey) return;
	const index = rows().indexOf(target);
	const item = list.items[index];
	if (!item || action.busy) return;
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
	else if (pressed === 'e' && item.status === 'approved' && !item.isOwner)
		model.startReply(item.id);
	else if (pressed === 'x' || pressed === ' ') {
		model.selected = model.selected.includes(item.id)
			? model.selected.filter((id) => id !== item.id)
			: [...model.selected, item.id];
	}
}
</script>

<div class="page">
	<div class="filters">
		<Segmented
			label="按状态筛选"
			options={statusOptions}
			bind:value={list.filters.status}
			onchange={() => void model.apply()}
		/>
		<div class="where">
			<div class="owner"><Select size="sm" aria-label="按来源筛选" options={ownerOptions} bind:value={model.owner} onchange={() => { if (model.owner !== 'post') void model.apply(); }} /></div>
			{#if model.owner === 'post'}
				<div class="post"><Select size="sm" aria-label="选择文章" name="postId" placeholder="选择文章" options={context.posts} bind:value={() => model.postId || undefined, (next) => (model.postId = next ?? '')} onchange={() => void model.apply()} /></div>
			{/if}
		</div>
		<Button variant="ghost" size="sm" icon={RefreshCw} busy={list.busy && loaded} onclick={() => model.apply()}>刷新</Button>
	</div>

	{#if resultText}<Notice tone="ok">{resultText}</Notice>{/if}
	<Feedback task={action} quiet />

	<Panel title={heading} description={list.total ? `共 ${list.total} 条` : undefined} flush>
		{#snippet actions()}
			{#if list.items.length > 0}<p class="keys" aria-label="键盘操作">
				<kbd>J</kbd><kbd>K</kbd> 上下 <kbd>A</kbd> 通过 <kbd>R</kbd> 拒绝 <kbd>E</kbd> 回复 <kbd>D</kbd> 删除 <kbd>X</kbd> 选择
			</p>{/if}
		{/snippet}

		{#if list.items.length > 0}
			<div class="bar">
				<Checkbox
					aria-label="选择本页全部留言"
					checked={everyone}
					indeterminate={some}
					onchange={(event) => model.selectAll(event.currentTarget.checked)}
				/>
				{#if model.selected.length}
					<span class="count">已选 {model.selected.length} 条</span>
					<span class="spacer"></span>
					<Button size="sm" variant="primary" icon={Check} disabled={action.busy} onclick={approveSelected}>批量通过</Button>
					<Button size="sm" icon={Ban} disabled={action.busy} onclick={rejectSelected}>批量拒绝</Button>
					<Button size="sm" danger icon={Trash2} disabled={action.busy} onclick={removeSelected}>批量删除</Button>
				{:else}
					<span class="count dim">全选本页</span>
				{/if}
			</div>
		{/if}

		<Feedback task={list} quiet retry={() => model.apply()} />
		{#if !loaded && list.busy}
			<div class="pad"><Skeleton rows={4} /></div>
		{:else if list.items.length === 0 && !list.error}
			{#if list.filters.status === 'pending'}
				<EmptyState glyph="静" title="没有待审的留言" description="读者留言之后会先出现在这里，通过了才会显示在前台。">
					{#snippet actions()}<Button size="sm" onclick={() => { list.filters.status = undefined; void model.apply(); }}>看看全部留言</Button>{/snippet}
				</EmptyState>
			{:else}
				<EmptyState glyph="空" title="这里还没有留言" description="换一个状态或来源试试，或者等读者来坐坐。" />
			{/if}
		{:else}
			<!-- 快捷键作用在留言行上，行本身用 roving tabindex 进出；这里只是事件的汇集点。 -->
			<div role="presentation" bind:this={listElement} onkeydown={key} onfocusin={focusIn}>
				<List label="留言" busy={list.busy}>
					{#each list.items as item, index (item.id)}
						<CommentItem
							{item}
							showStatus={!list.filters.status}
							{model}
							title={item.postId ? context.titles[item.postId] : undefined}
							parent={item.parentId ? (list.items.find((other) => other.id === item.parentId)?.nickname ?? context.parents[item.parentId]) : undefined}
							current={index === Math.min(current, list.items.length - 1)}
							remove={() => remove(item)}
							spamSource={() => spamSource(item)}
							moderate={(status) => moderate(item, status)}
						/>
					{/each}
				</List>
			</div>
		{/if}
		{#snippet footer()}
			{#if list.items.length > 0}<Pager {list} go={model.go} />{/if}
		{/snippet}
	</Panel>
</div>

<style>
	.page {
		display: grid;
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
		border: 1px solid var(--line-strong);
		border-block-end-width: 2px;
		border-radius: var(--r-ctl);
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
	.spacer {
		flex: 1;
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
