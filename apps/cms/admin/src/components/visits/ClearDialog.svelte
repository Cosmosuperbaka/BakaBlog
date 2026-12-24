<script lang="ts">
import { paths } from '../../lib/admin.svelte.ts';
import type { visits } from '../../lib/visits.svelte.ts';
import Feedback from '../Feedback.svelte';
import Button from '../ui/Button.svelte';
import Dialog from '../ui/Dialog.svelte';
import Field from '../ui/Field.svelte';
import Input from '../ui/Input.svelte';
import { toast } from '../ui/overlays.svelte.ts';
import { number } from './words.ts';

/** 删掉一段时间的访问记录：有人灌水，或者自己试出来的那几次。 */
let {
	open = $bindable(false),
	model,
	since,
	from,
	to,
}: {
	open?: boolean;
	model: ReturnType<typeof visits>;
	/** 最早一条记录是哪天。 */
	since: string;
	/** 眼前这一段的起止，打开时先填上。 */
	from: string;
	to: string;
} = $props();

const clearing = $derived(model.clearing);
let days = $state({ from: '', to: '' });
$effect(() => {
	if (open) days = { from: from < since ? since : from, to };
});
const count = $derived((Date.parse(days.to) - Date.parse(days.from)) / 86_400_000 + 1);

async function clear() {
	const removed = await model.clear(days);
	if (removed === null) return;
	open = false;
	toast(removed ? `删掉了 ${number(removed)} 次打开` : '这几天本来就没有记录');
}
</script>

<Dialog bind:open title="删除访问记录" size="sm" busy={clearing.busy}>
	<div class="form">
		<p>这几天的记录会全部删掉，找不回来。想留底，先<a href={paths.backup}>下载一份备份</a>。</p>
		<Feedback task={clearing} quiet inline />
		<div class="days">
			<Field label="从" error={clearing.fields.from}>
				<Input name="from" type="date" min={since} max={to} bind:value={days.from} />
			</Field>
			<Field label="到" error={clearing.fields.to}>
				<Input name="to" type="date" min={since} max={to} bind:value={days.to} />
			</Field>
		</div>
	</div>
	{#snippet actions()}
		<Button variant="ghost" disabled={clearing.busy} onclick={() => (open = false)}>取消</Button>
		<Button variant="primary" danger busy={clearing.busy} onclick={clear}>{count > 0 ? `删除这 ${number(count)} 天` : '删除'}</Button>
	{/snippet}
</Dialog>

<style>
	.form {
		display: grid;
		gap: var(--s-4);
	}
	.days {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--s-4);
	}
</style>
