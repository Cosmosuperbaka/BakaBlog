<script lang="ts">
import CalendarClock from '@lucide/svelte/icons/calendar-clock';
import CalendarX from '@lucide/svelte/icons/calendar-x';
import Undo2 from '@lucide/svelte/icons/undo-2';
import type { postEditor } from '../../lib/post-editor.svelte.ts';
import { fullTime, when } from '../time.ts';
import Button from '../ui/Button.svelte';
import Field from '../ui/Field.svelte';
import Input from '../ui/Input.svelte';
import { fold } from '../ui/motion.ts';
import { ask } from '../ui/overlays.svelte.ts';
import { localInput } from './fields.ts';

/**
 * 右栏的「发布」一组：什么时候发的，定时发布与取消定时，撤回。
 * 立即发布与更新在顶栏，这里不重复放。
 */
let {
	model,
	locked = false,
	clear,
	explain,
}: {
	model: ReturnType<typeof postEditor>;
	/** 冲突或有备份待处理时，整组不可操作。 */
	locked?: boolean;
	/** 定时之前先看检查结果，不能继续时给 false。 */
	clear: () => Promise<boolean>;
	/** 没成的时候带到说明那里。 */
	explain: () => void;
} = $props();

const post = $derived(model.post);
// 已发布文章有本地修改时，撤回这类依赖服务器内容的操作先停一停。
const held = $derived(locked || model.action.busy || (post?.status === 'published' && model.dirty));
let picking = $state(false);
const min = localInput(new Date());

function pick() {
	// 默认给明天的整点，多数时候只要改一下钟点。
	if (!model.at) {
		const tomorrow = new Date(Date.now() + 24 * 3600_000);
		tomorrow.setMinutes(0, 0, 0);
		model.at = localInput(tomorrow);
	}
	picking = true;
}

async function schedule() {
	if (!(await clear())) return;
	if (await model.schedule()) picking = false;
	else explain();
}

async function unpublish() {
	const scheduled = post?.status === 'scheduled';
	const confirmed = await ask({
		title: scheduled ? '取消定时发布？' : '撤回这篇文章？',
		message: scheduled
			? '文章回到草稿，不会再自动发布。'
			: '文章回到草稿，读者在下次部署后就看不到它了。地址与留言都会保留。',
		confirm: scheduled ? '取消定时' : '撤回为草稿',
		danger: !scheduled,
	});
	if (confirmed && !(await model.unpublish())) explain();
}
</script>

<div class="box">
	<div class="state">
		{#if post}
			{#if post.status === 'scheduled' && post.scheduledAt}
				<p class="appear">将于 <time datetime={post.scheduledAt}>{fullTime(post.scheduledAt)}</time> 自动发布{#if post.scheduledBy}，由{post.scheduledBy}设定{/if}。</p>
			{:else if post.status === 'published' && post.publishedAt}
				<p class="appear">首发于 <time datetime={post.publishedAt} title={fullTime(post.publishedAt)}>{when(post.publishedAt)}</time>{#if post.contentUpdatedAt !== post.publishedAt}，内容更新于 <time datetime={post.contentUpdatedAt} title={fullTime(post.contentUpdatedAt)}>{when(post.contentUpdatedAt)}</time>{/if}。</p>
			{:else}
				<p class="appear">只有你看得到。{#if post.publishedAt}之前发布过，原来的地址还留着。{/if}</p>
			{/if}
		{:else}
			<p>写上标题后自动保存成草稿。</p>
		{/if}
	</div>

	{#if post && post.status !== 'published'}
		{#if picking || post.status === 'scheduled'}
			<div class="when" transition:fold>
				<Field label={post.status === 'scheduled' ? '改成另一个时间' : '在这个时间发布'} error={model.action.fields.at}>
					<Input name="at" type="datetime-local" {min} bind:value={model.at} disabled={held} />
				</Field>
				<div class="row">
					<Button size="sm" variant="secondary" icon={CalendarClock} busy={model.action.busy} disabled={held || !model.at} onclick={schedule}>
						{post.status === 'scheduled' ? '改定时间' : '定时发布'}
					</Button>
					{#if post.status === 'scheduled'}
						<Button size="sm" variant="ghost" icon={CalendarX} disabled={held} onclick={unpublish}>取消定时</Button>
					{:else}
						<Button size="sm" variant="ghost" disabled={model.action.busy} onclick={() => (picking = false)}>不定时了</Button>
					{/if}
				</div>
			</div>
		{:else}
			<Button size="sm" variant="ghost" icon={CalendarClock} disabled={held} onclick={pick}>选个时间定时发布</Button>
		{/if}
	{:else if post?.status === 'published'}
		<Button size="sm" variant="ghost" danger icon={Undo2} disabled={held} onclick={unpublish}>撤回为草稿</Button>
		{#if model.dirty}<p class="note" transition:fold>先更新或撤销本地修改，才能撤回。</p>{/if}
	{/if}
</div>

<style>
	.box {
		display: flex;
		flex-direction: column;
		gap: var(--s-3);
		align-items: flex-start;
	}
	.state {
		display: grid;
		gap: 0.4rem;
		justify-items: start;
	}
	.state p,
	.note {
		color: var(--ink-soft);
		font-size: var(--fs--1);
		line-height: 1.65;
	}
	.when {
		display: grid;
		gap: var(--s-2);
		inline-size: 100%;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--s-1);
	}
</style>
