<script lang="ts">
import type { MediaRef } from '@bakablog/contract';
import Checkbox from './ui/Checkbox.svelte';
import Field from './ui/Field.svelte';
import Input from './ui/Input.svelte';

/**
 * 引用一张媒体（封面这类可有可无的图）：勾上才出现媒体 ID 与替代文字两栏。
 * 字段名是 <name>.mediaId、<name>.alt，和接口报错的路径一致。
 */
let {
	value = $bindable(),
	name = 'cover',
	label = '封面',
	errors = {},
}: {
	value: MediaRef | null;
	name?: string;
	label?: string;
	/** 任务的 fields，按 <name>.mediaId 这样的路径取各栏的错误。 */
	errors?: Record<string, string>;
} = $props();
</script>

<div class="ref">
	<Checkbox
		checked={!!value}
		onchange={(event) => (value = event.currentTarget.checked ? { mediaId: '', alt: '' } : null)}
	>{label}</Checkbox>
	{#if value}
		<div class="pair">
			<Field label="媒体 ID" error={errors[`${name}.mediaId`]}>
				<Input name={`${name}.mediaId`} bind:value={value.mediaId} class="mono" />
			</Field>
			<Field label="替代文字" hint="图片看不到时读出的一句话" error={errors[`${name}.alt`]}>
				<Input name={`${name}.alt`} bind:value={value.alt} />
			</Field>
		</div>
	{/if}
</div>

<style>
	.ref {
		display: grid;
		gap: var(--s-3);
	}
	.pair {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
		gap: var(--s-3) var(--s-4);
		padding: var(--s-3) var(--s-4);
		border-inline-start: 2px solid var(--gold-line);
	}
	.pair :global(.mono input) {
		font-family: var(--f-mono);
		font-size: 0.875rem;
	}
	@media (width < 40rem) {
		.pair {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
