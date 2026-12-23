<script lang="ts">
import type { Snippet } from 'svelte';

/** 编辑页的测试里代替正文编辑器：标题照常，正文是一个普通文本框，跳到第几行记在 data-line 上。 */
let {
	value = $bindable(),
	mode = $bindable(),
	previewing = $bindable(),
	header,
}: { value: string; mode?: string; previewing?: boolean; header?: Snippet } = $props();
let text: HTMLTextAreaElement;
export function locate(line: number) {
	text.dataset.line = String(line);
	text.focus();
}
export function focus() {
	text.focus();
}
</script>

{@render header?.()}
<textarea name="body" aria-label="正文" bind:this={text} bind:value></textarea>
