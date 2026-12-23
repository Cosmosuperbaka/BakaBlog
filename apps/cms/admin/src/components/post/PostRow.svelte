<script lang="ts">
import { limits, type PostSummary } from '@bakablog/contract';
import History from '@lucide/svelte/icons/history';
import PenLine from '@lucide/svelte/icons/pen-line';
import Trash2 from '@lucide/svelte/icons/trash-2';
import { editPath, revisionPath } from '../../lib/admin.svelte.ts';
import type { posts } from '../../lib/posts.svelte.ts';
import { statusBadge, statusLabel } from '../status.ts';
import { fullTime, stamp } from '../time.ts';
import Badge from '../ui/Badge.svelte';
import Menu from '../ui/Menu.svelte';
import { leave } from '../ui/motion.ts';
import { ask, toast } from '../ui/overlays.svelte.ts';

/** 文章列表的一行：标题与地址、分类、状态（定时带上时刻）、来源、更新时间，行尾是更多操作。 */
let { item, model }: { item: PostSummary; model: ReturnType<typeof posts> } = $props();

async function remove() {
	const confirmed = await ask({
		title: `把《${item.title}》移进回收站？`,
		message: `${item.status === 'published' ? '下次构建前台之后读者就看不到它了。' : ''}${limits.trashDays} 天内可以从回收站恢复为草稿。`,
		confirm: '移进回收站',
		danger: true,
	});
	if (confirmed && (await model.remove(item.id))) toast('已移进回收站');
}
</script>

<tr out:leave>
	<td class="title">
		<a href={editPath(item.id)}>{item.title || '（无标题）'}</a>
		<code>/posts/{item.slug}</code>
	</td>
	<td class="nowrap">{item.category}</td>
	<td class="nowrap">
		<Badge {...statusBadge[item.status]}>{statusLabel[item.status]}</Badge>
		{#if item.status === 'scheduled' && item.scheduledAt}
			<time class="latin due" datetime={item.scheduledAt} title={fullTime(item.scheduledAt)}>{stamp(item.scheduledAt)}</time>
		{/if}
	</td>
	<td class="nowrap">
		{#if item.origin === 'agent'}<span class="agent">Agent</span>{:else}<span class="muted">手动</span>{/if}
	</td>
	<td class="nowrap"><time class="latin" datetime={item.updatedAt} title={fullTime(item.updatedAt)}>{stamp(item.updatedAt)}</time></td>
	<td class="actions">
		<Menu
			title={`《${item.title}》的更多操作`}
			items={[
				{ label: '编辑', icon: PenLine, href: editPath(item.id) },
				{ label: '历史版本', icon: History, href: revisionPath(item.id) },
				'separator',
				{ label: '移进回收站', icon: Trash2, danger: true, disabled: model.action.busy, onselect: remove },
			]}
		/>
	</td>
</tr>

<style>
	.title {
		min-inline-size: 16rem;
	}
	.title a {
		display: block;
		font-family: var(--f-bold);
		font-weight: 700;
		font-size: var(--fs-1);
		line-height: 1.5;
		text-decoration: none;
	}
	code {
		color: var(--ink-soft);
		font-size: var(--fs--2);
		overflow-wrap: anywhere;
	}
	.due {
		display: block;
		margin-block-start: 0.25rem;
		color: var(--ochre);
		font-size: var(--fs--2);
	}
	.agent {
		color: var(--red);
		font-family: var(--f-latin);
		font-style: italic;
	}
</style>
