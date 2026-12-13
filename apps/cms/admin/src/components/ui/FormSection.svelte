<script lang="ts">
import type { Snippet } from 'svelte';
import Panel from './Panel.svelte';

/**
 * 表单区块：一组相关字段放在一张纸上，页脚放保存一类的按钮。
 * disabled 时整组字段一起禁用（提交中用它防止改到一半），用的是原生 fieldset 的行为。
 */
let {
	title,
	description,
	disabled = false,
	/** 字段排成几列；窄窗口下一律一列。 */
	columns = 1,
	actions,
	footer,
	children,
}: {
	title?: string | undefined;
	description?: string | undefined;
	disabled?: boolean | undefined;
	columns?: 1 | 2 | undefined;
	actions?: Snippet | undefined;
	footer?: Snippet | undefined;
	children: Snippet;
} = $props();

const uid = $props.id();
</script>

<Panel {title} {description} {actions} {footer} headingId={`section-${uid}`}>
	<fieldset class={['fields', columns === 2 && 'two']} {disabled} aria-labelledby={title ? `section-${uid}` : undefined}>
		{@render children()}
	</fieldset>
</Panel>

<style>
	.fields {
		display: grid;
		gap: var(--s-4) var(--s-5);
		min-inline-size: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}
	.two {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
	/* 跨两列的字段：给 Field 外面包一层 <div class="wide">。 */
	.two > :global(.wide) {
		grid-column: 1 / -1;
	}
	@media (width < 48rem) {
		.two {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
