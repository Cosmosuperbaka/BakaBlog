<script lang="ts">
import type { Snippet } from 'svelte';

/**
 * 徽标：状态（草稿、已发布、待审…）与计数。颜色按角色取：
 * ok 松绿（成功）、warn 赭黄（定时、待处理）、danger 朱红（失败、垃圾）、
 * info 淡墨底（站主之类的身份）、neutral 墨线（草稿、其余）。
 * solid 实底：已发布这类确定的状态，以及数字角标。
 */
let {
	tone = 'neutral',
	solid = false,
	/** 前面一个小圆点，用在表格的状态列里。 */
	dot = false,
	children,
}: {
	tone?: 'neutral' | 'ok' | 'warn' | 'danger' | 'info' | undefined;
	solid?: boolean | undefined;
	dot?: boolean | undefined;
	children: Snippet;
} = $props();
</script>

<span class={['badge', tone, solid && 'solid']}>
	{#if dot}<span class="dot" aria-hidden="true"></span>{/if}{@render children()}
</span>

<style>
	.badge {
		--tone: var(--ink);
		--tint: transparent;
		display: inline-flex;
		align-items: center;
		gap: 0.35em;
		block-size: 1.5rem;
		padding-inline: 0.6em;
		border: 1px solid var(--tone);
		background-color: var(--tint);
		color: var(--tone);
		font-size: var(--fs--2);
		line-height: 1;
		letter-spacing: 0.06em;
		white-space: nowrap;
		vertical-align: middle;
		font-variant-numeric: tabular-nums;
	}
	.ok {
		--tone: var(--green);
		--tint: var(--tint-ok);
	}
	.warn {
		--tone: var(--ochre);
		--tint: var(--tint-warn);
	}
	.danger {
		--tone: var(--red);
		--tint: var(--red-wash);
	}
	.info {
		--tone: var(--ink-soft);
		--tint: var(--paper-lo);
	}
	.dot {
		inline-size: 0.4rem;
		block-size: 0.4rem;
		border-radius: 50%;
		background-color: currentColor;
	}
	/* 实底：已发布这类确定的状态与数字角标，墨底纸字；朱红只在有待办时出现，面积小。 */
	.solid {
		justify-content: center;
		min-inline-size: 1.25rem;
		block-size: 1.25rem;
		padding-inline: 0.35em;
		border: 0;
		background-color: var(--tone);
		color: var(--paper);
		letter-spacing: 0;
	}
</style>
