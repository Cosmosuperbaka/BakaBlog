<script lang="ts">
import Check from '@lucide/svelte/icons/check';
import CloudOff from '@lucide/svelte/icons/cloud-off';
import HardDriveDownload from '@lucide/svelte/icons/hard-drive-download';
import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
import { fullTime, when } from '../time.ts';
import Spinner from '../ui/Spinner.svelte';

type Status = 'idle' | 'pending' | 'saving' | 'failed' | 'conflict' | 'recoverable' | 'unpublished';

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
	if (offline) return { tone: 'danger', text: '离线：恢复连接后再保存', icon: CloudOff } as const;
	switch (status) {
		case 'saving':
			return { tone: 'busy', text: '保存中…' } as const;
		case 'pending':
			return { tone: 'muted', text: '有改动，停笔一秒后自动保存' } as const;
		case 'failed':
			return { tone: 'danger', text: '没能保存', icon: TriangleAlert } as const;
		case 'conflict':
			return { tone: 'danger', text: '和别处的修改冲突了', icon: TriangleAlert } as const;
		case 'recoverable':
			return { tone: 'warn', text: '有本地备份待处理', icon: HardDriveDownload } as const;
		case 'unpublished':
			return {
				tone: 'warn',
				text: '本地有未发布的修改',
				icon: HardDriveDownload,
			} as const;
		default:
			return created
				? ({
						tone: 'ok',
						text: `已保存${saved ? ` · ${when(saved, now)}` : ''}`,
						icon: Check,
					} as const)
				: ({ tone: 'muted', text: '还没有保存' } as const);
	}
});
</script>

<p class="status" data-tone={view.tone} role="status" title={saved && status === 'idle' ? fullTime(saved) : undefined}>
	{#if view.tone === 'busy'}
		<Spinner size="0.8rem" />
	{:else if 'icon' in view}
		{@const Icon = view.icon}
		<Icon size={14} strokeWidth={1.8} aria-hidden="true" />
	{:else}
		<span class="dot" aria-hidden="true"></span>
	{/if}
	<span>{view.text}</span>
</p>

<style>
	.status {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		min-block-size: 1.75rem;
		padding: 0 0.7rem;
		border-radius: var(--r-round);
		color: var(--ink-soft);
		font-size: var(--fs--1);
		letter-spacing: 0.04em;
		white-space: nowrap;
		transition:
			color var(--t-2) var(--ease-out),
			background-color var(--t-2) var(--ease-out);
	}
	.dot {
		inline-size: 0.45rem;
		block-size: 0.45rem;
		border-radius: 50%;
		background: currentColor;
		opacity: 0.7;
	}
	[data-tone='ok'] {
		color: var(--malachite);
	}
	[data-tone='warn'] {
		background: var(--tint-warn);
		color: color-mix(in oklab, var(--gamboge) 70%, var(--ink));
	}
	[data-tone='danger'] {
		background: var(--tint-danger);
		color: var(--cinnabar);
	}
	@media (prefers-reduced-motion: reduce) {
		.status {
			transition: none;
		}
	}
</style>
