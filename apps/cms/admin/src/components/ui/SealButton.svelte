<script lang="ts">
import type { Snippet } from 'svelte';
import type { HTMLButtonAttributes } from 'svelte/elements';

/**
 * 朱印按钮：只给发布这类有仪式感的动作，一屏最多一枚。
 * 印文两到四个字最好看。stamped 从假变真时钤一次印（例如发布成功后）。
 */
type Props = {
	/** yin 朱底留白字（默认）；yang 朱框朱字，用于撤回这类反向动作。 */
	variant?: 'yin' | 'yang' | undefined;
	busy?: boolean | undefined;
	disabled?: boolean | undefined;
	stamped?: boolean | undefined;
	children: Snippet;
} & Omit<HTMLButtonAttributes, 'children'>;

let {
	variant = 'yin',
	busy = false,
	disabled = false,
	stamped = false,
	type = 'button',
	children,
	class: extra = '',
	...rest
}: Props = $props();
</script>

<button
	{...rest}
	{type}
	class={['seal pt-seal pt-seal--wide', variant === 'yang' && 'pt-seal--yang', stamped && 'pt-seal--stamp', busy && 'busy', extra]}
	disabled={disabled || busy}
	aria-busy={busy || undefined}
><span class="text">{@render children()}</span></button>

<style>
	.seal {
		font-family: var(--f-display);
		font-size: 1.0625rem;
		letter-spacing: 0.22em;
		min-block-size: var(--ctl-h);
		padding-inline: 1.05em 0.95em;
	}
	.text {
		margin-inline-end: -0.22em;
	}
	/* 悬停时印面微微抬起，像要落下去之前。 */
	.seal:hover:not(:disabled) {
		transform: translateY(-1px) rotate(-1.2deg);
	}
	.seal:disabled {
		cursor: not-allowed;
		opacity: 0.45;
	}
	/* 处理中：印按在纸上不动，字色淡一点，读屏由 aria-busy 告知。 */
	.seal.busy {
		cursor: progress;
		opacity: 1;
		transform: scale(0.95);
	}
	.seal.busy .text {
		opacity: 0.6;
	}
</style>
