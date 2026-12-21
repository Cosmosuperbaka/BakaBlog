<script lang="ts">
import type { MediaRef } from '@bakablog/contract';
import ImagePlus from '@lucide/svelte/icons/image-plus';
import { onMount } from 'svelte';
import { mediaIndex } from '../lib/media-index.svelte.ts';
import MediaPicker from './media/MediaPicker.svelte';
import Button from './ui/Button.svelte';
import Field from './ui/Field.svelte';
import Input from './ui/Input.svelte';
import { develop, fold } from './ui/motion.ts';

/**
 * 引用一张媒体（封面这类可有可无的图）：从媒体库挑或当场上传，再写一句替代文字。
 * 字段名是 <name>.mediaId、<name>.alt，和接口报错的路径一致；媒体 ID 放在隐藏栏里，
 * 报错定位时落到「选图」按钮上。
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

const uid = $props.id();
let picking = $state(false);
const media = $derived(value?.mediaId ? mediaIndex.find(value.mediaId) : undefined);
const idError = $derived(errors[`${name}.mediaId`]);

onMount(() => {
	void mediaIndex.load();
});
</script>

<div class="ref" role="group" aria-labelledby={`${uid}-label`}>
	<span class="label" id={`${uid}-label`}>{label}</span>
	<div class="row" class:invalid={!!idError}>
		<button
			type="button"
			class="thumb"
			name={`${name}.mediaId`}
			aria-label={value ? `换一张${label}` : `选${label}`}
			aria-describedby={idError ? `${uid}-error` : undefined}
			onclick={() => (picking = true)}
		>
			{#if media}
				{#key media.path}<img class="appear" src={media.path} alt="" width={media.width} height={media.height} {@attach develop} />{/key}
			{:else if value}
				<span class="missing">找不到这张图</span>
			{:else}
				<ImagePlus size={20} strokeWidth={1.5} aria-hidden="true" />
			{/if}
		</button>
		<div class="info">
			{#if value}
				<span class="file">{media?.filename ?? value.mediaId}</span>
				{#if media}<span class="meta">{media.width} × {media.height}</span>{/if}
				<div class="ops">
					<Button size="sm" variant="ghost" onclick={() => (picking = true)}>换一张</Button>
					<Button size="sm" variant="ghost" danger onclick={() => (value = null)}>不用了</Button>
				</div>
			{:else}
				<span class="meta">还没有{label}</span>
				<div class="ops"><Button size="sm" onclick={() => (picking = true)}>选图或上传</Button></div>
			{/if}
		</div>
	</div>
	{#if idError}<p class="error" id={`${uid}-error`} transition:fold>{idError}</p>{/if}
	{#if value}
		<div transition:fold>
			<Field label="替代文字" hint="图片看不到时读出的一句话" error={errors[`${name}.alt`]}>
				<Input name={`${name}.alt`} bind:value={value.alt} />
			</Field>
		</div>
	{/if}
</div>

<MediaPicker
	bind:open={picking}
	title={`选${label}`}
	initial={value?.mediaId ?? null}
	onpick={(picked) => {
		value = { mediaId: picked.id, alt: value?.alt || picked.filename.replace(/\.[^.]+$/, '') };
	}}
/>

<style>
	.ref {
		display: flex;
		flex-direction: column;
		gap: var(--s-2);
	}
	.label {
		color: var(--ink);
		font-size: var(--fs--1);
		letter-spacing: 0.05em;
	}
	.row {
		display: flex;
		align-items: center;
		gap: var(--s-3);
		min-inline-size: 0;
	}
	.thumb {
		display: grid;
		flex: none;
		place-items: center;
		inline-size: 5.5rem;
		aspect-ratio: 4 / 3;
		overflow: hidden;
		padding: 0;
		border: 1px dashed var(--line);
		background: var(--paper-hi);
		color: var(--ink-soft);
		cursor: pointer;
		transition: border-color var(--t-1) var(--ease-rise);
	}
	.thumb:hover {
		border-color: var(--ink-soft);
		color: var(--ink);
	}
	.thumb:has(img) {
		border-style: solid;
		border-color: var(--line);
	}
	.invalid .thumb {
		border-color: var(--red);
	}
	img {
		inline-size: 100%;
		block-size: 100%;
		object-fit: cover;
	}
	.missing {
		padding: 0.25rem;
		color: var(--red);
		font-size: var(--fs--2);
		text-align: center;
	}
	.info {
		display: grid;
		gap: 0.1rem;
		min-inline-size: 0;
	}
	.file {
		overflow: hidden;
		font-size: var(--fs--1);
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.meta {
		color: var(--ink-soft);
		font-size: var(--fs--2);
		font-variant-numeric: tabular-nums;
	}
	.ops {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
		margin-block-start: 0.2rem;
		margin-inline-start: -0.5rem;
	}
	.ops:has(:global(.btn:only-child)) {
		margin-inline-start: 0;
	}
	.error {
		color: var(--red);
		font-size: var(--fs--1);
	}
</style>
