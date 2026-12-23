<script lang="ts">
import { limits, type PostSummary } from '@bakablog/contract';
import ArchiveRestore from '@lucide/svelte/icons/archive-restore';
import Trash2 from '@lucide/svelte/icons/trash-2';
import type { posts } from '../../lib/posts.svelte.ts';
import { fullTime, when } from '../time.ts';
import Button from '../ui/Button.svelte';
import { leave } from '../ui/motion.ts';
import { ask, toast } from '../ui/overlays.svelte.ts';

/** 回收站的一行：恢复为草稿，或者二次确认后永久删除。 */
let { item, model }: { item: PostSummary; model: ReturnType<typeof posts> } = $props();

// 回收站里的文章到期自动清除，提醒还剩几天。
const left = $derived(
	item.deletedAt
		? Math.max(
				0,
				limits.trashDays -
					Math.floor((Date.now() - new Date(item.deletedAt).getTime()) / 86_400_000),
			)
		: null,
);

async function restore() {
	if (await model.restore(item.id)) toast(`《${item.title}》已恢复为草稿`);
}

async function purge() {
	if (
		await ask({
			title: `永久删除《${item.title}》？`,
			message: '文章和它的全部历史版本都会删掉，不能恢复。旧地址的跳转也会一并失效。',
			confirm: '永久删除',
			danger: true,
		})
	) {
		if (await model.purge(item.id)) toast('已永久删除');
	}
}
</script>

<tr out:leave>
	<td class="title">
		<span class="name">{item.title || '（无标题）'}</span>
		<code>/posts/{item.slug}</code>
	</td>
	<td class="nowrap">{item.category}</td>
	<td class="nowrap">
		{#if item.deletedAt}
			<time datetime={item.deletedAt} title={fullTime(item.deletedAt)}>{when(item.deletedAt)}</time>
			{#if left !== null}<span class="left" class:soon={left <= 3}>{left ? `${left} 天后清除` : '即将清除'}</span>{/if}
		{/if}
	</td>
	<td class="actions">
		<Button size="sm" icon={ArchiveRestore} disabled={model.action.busy} onclick={restore}>恢复为草稿</Button>
		<Button size="sm" variant="ghost" danger icon={Trash2} disabled={model.action.busy} onclick={purge}>永久删除</Button>
	</td>
</tr>

<style>
	.title {
		min-inline-size: 16rem;
	}
	.name {
		display: block;
		font-family: var(--f-bold);
		font-weight: 700;
		font-size: var(--fs-1);
		line-height: 1.5;
	}
	code {
		color: var(--ink-soft);
		font-size: var(--fs--2);
		overflow-wrap: anywhere;
	}
	.left {
		display: block;
		color: var(--ink-soft);
		font-size: var(--fs--2);
	}
	.soon {
		color: var(--red);
	}
</style>
