<script lang="ts">
import CloudOff from '@lucide/svelte/icons/cloud-off';
import HardDriveDownload from '@lucide/svelte/icons/hard-drive-download';
import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
import type { postEditor } from '../../lib/post-editor.svelte.ts';
import { fullTime, when } from '../time.ts';
import Tick from '../ui/Tick.svelte';
import Waiting from '../ui/Waiting.svelte';

type Status = ReturnType<typeof postEditor>['status'];

/** 页头的保存状态：一个小记号加一句话，变化时读屏会念出来。 */
let {
	status,
	saved,
	offline = false,
	created = true,
}: {
	status: Status;
	/** 服务端最后一次写入的时间。 */
	saved?: string | undefined;
	offline?: boolean | undefined;
	/** 新文章还没存过一次。 */
	created?: boolean | undefined;
} = $props();

// 「几分钟前」要跟着时间走，每半分钟刷新一次。
let now = $state(new Date());
$effect(() => {
	const timer = setInterval(() => (now = new Date()), 30_000);
	return () => clearInterval(timer);
});

const view = $derived.by(() => {
	if (offline)
		return {
			tone: 'danger',
			text: status === 'idle' ? '离线' : '离线，修改先存在本机',
			icon: CloudOff,
		} as const;
	switch (status) {
		case 'saving':
			return { tone: 'busy', text: '保存中…' } as const;
		case 'pending':
			return { tone: 'muted', text: '有改动，停笔一秒后自动保存' } as const;
		case 'untitled':
			return { tone: 'muted', text: '写上标题才能保存，正文先存在本机' } as const;
		case 'failed':
			return { tone: 'danger', text: '没能保存，先存在本机', icon: TriangleAlert } as const;
		case 'conflict':
			return { tone: 'danger', text: '和别处的修改冲突了', icon: TriangleAlert } as const;
		case 'recoverable':
			return { tone: 'warn', text: '有本地备份待处理', icon: HardDriveDownload } as const;
		case 'unpublished':
			return {
				tone: 'warn',
				text: '修改只在本机，按「更新」才会公开',
				icon: HardDriveDownload,
			} as const;
		default:
			return created
				? ({
						tone: 'ok',
						text: `已保存${saved ? ` · ${when(saved, now)}` : ''}`,
						icon: Tick,
					} as const)
				: ({ tone: 'muted', text: '还没有保存' } as const);
	}
});
// 状态真的变了才重新显现；只是「几分钟前」往后走了一格时，原地换字，不去引人看。
const phase = $derived(offline ? 'offline' : created ? status : `new-${status}`);
</script>

<p class="status" data-tone={view.tone} role="status" title={saved && status === 'idle' ? fullTime(saved) : undefined}>
	{#key phase}
		<span class="words appear">
			{#if view.tone === 'busy'}
				<Waiting />
			{:else if 'icon' in view}
				{@const Icon = view.icon}
				<Icon size={14} strokeWidth={1.8} aria-hidden="true" />
			{:else}
				<span class="dot" aria-hidden="true"></span>
			{/if}
			<span>{view.text}</span>
		</span>
	{/key}
</p>

<style>
	.status {
		display: inline-flex;
		align-items: center;
		min-block-size: 1.75rem;
		padding: 0 0.7rem;
		color: var(--ink-soft);
		font-size: var(--fs--1);
		letter-spacing: 0.04em;
		white-space: nowrap;
		transition:
			color var(--t-2) var(--ease-rise),
			background-color var(--t-2) var(--ease-rise);
	}
	.words {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
	}
	.dot {
		inline-size: 0.45rem;
		block-size: 0.45rem;
		border-radius: 50%;
		background: currentColor;
		opacity: 0.7;
	}
	[data-tone='ok'] {
		color: var(--ink-soft);
	}
	[data-tone='warn'] {
		background: var(--tint-warn);
		color: color-mix(in oklab, var(--ochre) 70%, var(--ink));
	}
	[data-tone='danger'] {
		background: var(--red-wash);
		color: var(--red);
	}
</style>
