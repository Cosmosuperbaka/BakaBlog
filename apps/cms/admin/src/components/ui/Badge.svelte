<script lang="ts">
import type { Snippet } from 'svelte';

/**
 * 徽标：状态（草稿、已发布、待审…）与计数。颜色按颜料的角色取：
 * ok 石绿（已发布、成功）、warn 藤黄（定时、待处理）、danger 朱砂（失败、垃圾）、
 * info 群青（技术向、进行中）、neutral 淡墨（草稿、其余）。
 * solid 是导航里的数字角标样式：圆形、实底。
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
		--tone: var(--ink-soft);
		--tint: var(--hover);
		display: inline-flex;
		align-items: center;
		gap: 0.35em;
		block-size: 1.375rem;
		padding-inline: 0.5em;
		border: 1px solid color-mix(in oklab, var(--tone) 30%, transparent);
		border-radius: var(--r-ctl);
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
		--tone: var(--malachite);
		--tint: var(--tint-ok);
	}
	.warn {
		--tone: var(--gamboge);
		--tint: var(--tint-warn);
	}
	.danger {
		--tone: var(--cinnabar);
		--tint: var(--tint-danger);
	}
	.info {
		--tone: var(--ultramarine);
		--tint: var(--tint-info);
	}
	.dot {
		inline-size: 0.4rem;
		block-size: 0.4rem;
		border-radius: 50%;
		background-color: currentColor;
	}
	/* 数字角标：实底，字用纸色。朱砂只在有待办时出现，面积小。 */
	.solid {
		justify-content: center;
		min-inline-size: 1.25rem;
		block-size: 1.25rem;
		padding-inline: 0.35em;
		border: 0;
		border-radius: var(--r-round);
		background-color: var(--tone);
		color: var(--paper-hi);
		letter-spacing: 0;
	}
</style>
