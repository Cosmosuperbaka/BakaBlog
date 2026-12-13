<script lang="ts">
import { channelNotes, type PostSummary } from '@bakablog/contract';
import History from '@lucide/svelte/icons/history';
import PenLine from '@lucide/svelte/icons/pen-line';
import Pin from '@lucide/svelte/icons/pin';
import Trash2 from '@lucide/svelte/icons/trash-2';
import { editPath, revisionPath } from '../../lib/admin.svelte.ts';
import type { posts } from '../../lib/posts.svelte.ts';
import { statusLabel, statusTone } from '../status.ts';
import { fullTime, when } from '../time.ts';
import Badge from '../ui/Badge.svelte';
import Button from '../ui/Button.svelte';
import Menu from '../ui/Menu.svelte';
import { ask, toast } from '../ui/overlays.svelte.ts';

/** 文章列表的一行：标题与地址、栏目、状态（定时带上时间）、标签、更新时间，行尾编辑与更多操作。 */
let { item, model }: { item: PostSummary; model: ReturnType<typeof posts> } = $props();

const shownTags = $derived(item.tags.slice(0, 3));

/** 定时的时刻：几月几日几点，跨年才写年份。 */
function moment(iso: string) {
	const date = new Date(iso);
	const clock = `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
	const day = `${date.getMonth() + 1}月${date.getDate()}日`;
	return `${date.getFullYear() === new Date().getFullYear() ? '' : `${date.getFullYear()}年`}${day} ${clock} 发布`;
}

async function remove() {
	if (
		await ask({
			title: `把《${item.title}》移进回收站？`,
			message:
				item.status === 'published'
					? '读者在下次部署后就看不到它了。三十天内可以从回收站恢复为草稿。'
					: '三十天内可以从回收站恢复为草稿。',
			confirm: '移进回收站',
			danger: true,
		})
	) {
		if (await model.remove(item.id)) toast('已移进回收站');
	}
}
</script>

<tr>
	<td class="title">
		<a href={editPath(item.id)}>{item.title}</a>
		<span class="sub">
			<code>/{item.slug}</code>
			{#if item.pinned}<span class="pin"><Pin size={12} strokeWidth={1.8} aria-hidden="true" />置顶</span>{/if}
			{#if item.series}<span>{item.series.name} · 第 {item.series.order} 篇</span>{/if}
		</span>
	</td>
	<td class="nowrap"><span class="channel" data-channel={item.channel}>{channelNotes[item.channel].name}</span></td>
	<td class="nowrap">
		<Badge tone={statusTone[item.status]} dot>{statusLabel[item.status]}</Badge>
		{#if item.status === 'scheduled' && item.scheduledAt}
			<time class="when" datetime={item.scheduledAt} title={fullTime(item.scheduledAt)}>{moment(item.scheduledAt)}</time>
		{/if}
	</td>
	<td class="tags">
		{#each shownTags as tag, index (index)}<span class="tag">{tag}</span>{/each}
		{#if item.tags.length > shownTags.length}<span class="more">+{item.tags.length - shownTags.length}</span>{/if}
	</td>
	<td class="nowrap muted"><time datetime={item.updatedAt} title={fullTime(item.updatedAt)}>{when(item.updatedAt)}</time></td>
	<td class="actions">
		<Button variant="ghost" size="sm" icon={PenLine} label="编辑《{item.title}》" href={editPath(item.id)} />
		<Menu
			title="更多操作"
			items={[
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
		color: var(--ink);
		font-size: var(--fs-0);
		text-decoration: none;
	}
	.title a:hover {
		color: var(--link);
		text-decoration: underline;
		text-decoration-color: var(--gold-line);
		text-underline-offset: 0.25em;
	}
	.sub {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.15rem var(--s-3);
		margin-block-start: 0.15rem;
		color: var(--ink-soft);
		font-size: var(--fs--2);
	}
	code {
		font-family: var(--f-mono);
		font-size: 0.75rem;
	}
	.pin {
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		color: var(--cinnabar);
	}
	.channel {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		font-size: var(--fs--1);
	}
	.channel::before {
		content: '';
		inline-size: 0.5rem;
		block-size: 0.5rem;
		border-radius: 1px;
		background: var(--malachite);
	}
	.channel[data-channel='tech']::before {
		background: var(--ultramarine);
		transform: rotate(45deg);
	}
	.when {
		display: block;
		margin-block-start: 0.2rem;
		color: var(--ink-soft);
		font-size: var(--fs--2);
		font-variant-numeric: tabular-nums;
	}
	.tags {
		font-size: var(--fs--1);
	}
	.tag {
		display: inline-block;
		margin: 0.1rem 0.3rem 0.1rem 0;
		padding: 0 0.45rem;
		border-radius: var(--r-ctl);
		background: var(--tint-ok);
		color: color-mix(in oklab, var(--malachite) 70%, var(--ink));
		font-size: var(--fs--2);
		line-height: 1.6;
	}
	.more {
		color: var(--ink-soft);
		font-size: var(--fs--2);
	}
</style>
