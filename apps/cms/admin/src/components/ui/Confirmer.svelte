<script lang="ts">
import Button from './Button.svelte';
import Dialog from './Dialog.svelte';
import { confirmation } from './overlays.svelte.ts';

/**
 * ask() 的宿主，外壳里挂一次。对话框常驻，回答后先关上再换内容，关闭的过渡与焦点归还才完整。
 * 危险的确认默认把焦点放在「取消」上，回车不会误删。
 */
type Entry = NonNullable<typeof confirmation.current>;
let shown = $state.raw<Entry | null>(null);
let open = $state(false);
$effect(() => {
	const entry = confirmation.current;
	if (entry) shown = entry;
	open = !!entry;
});
</script>

<Dialog
	bind:open
	size="sm"
	title={shown?.title ?? ''}
	description={shown?.message}
	onclose={() => shown?.settle(false)}
>
	{#snippet actions()}
		<Button autofocus={!!shown?.danger} onclick={() => shown?.settle(false)}>{shown?.cancel ?? '取消'}</Button>
		<Button
			variant="primary"
			danger={!!shown?.danger}
			autofocus={!shown?.danger}
			onclick={() => shown?.settle(true)}
		>{shown?.confirm ?? '确定'}</Button>
	{/snippet}
</Dialog>
