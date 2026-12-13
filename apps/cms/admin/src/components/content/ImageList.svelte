<script lang="ts">
import ArrowDown from '@lucide/svelte/icons/arrow-down';
import ArrowUp from '@lucide/svelte/icons/arrow-up';
import ImagePlus from '@lucide/svelte/icons/image-plus';
import X from '@lucide/svelte/icons/x';
import Button from '../ui/Button.svelte';
import Field from '../ui/Field.svelte';
import Input from '../ui/Input.svelte';
import MediaPicker from './MediaPicker.svelte';
import Thumb from './Thumb.svelte';

type Entry = { mediaId: string; alt: string; caption?: string };

/**
 * 一组可以增删、排序的图片（短记配图、相册照片）。图在上、文字在下，
 * 字段名按接口的路径写成 <prefix>.<序号>.<字段>，出错时能从提示里直接定位。
 */
let {
	items,
	prefix,
	caption = false,
	errors = {},
	addLabel = '添加图片',
	onadd,
	onmove,
	onremove,
}: {
	items: Entry[];
	prefix: string;
	/** 是否带「说明」一栏（相册照片有，短记配图没有）。 */
	caption?: boolean;
	errors?: Record<string, string>;
	addLabel?: string;
	onadd: (ids: string[]) => void;
	onmove: (from: number, to: number) => void;
	onremove: (index: number) => void;
} = $props();

let picking = $state(false);
</script>

<div class="images">
	{#if items.length}
		<ol class="rows">
			{#each items as entry, index (index)}
				<li class="row">
					<span class="no num" aria-hidden="true">{index + 1}</span>
					<Thumb id={entry.mediaId} size="4.5rem" />
					<div class="fields">
						<Field label="媒体 ID" error={errors[`${prefix}.${index}.mediaId`]}>
							<Input name={`${prefix}.${index}.mediaId`} class="mono" bind:value={entry.mediaId} />
						</Field>
						<Field label="替代文字" error={errors[`${prefix}.${index}.alt`]}>
							<Input name={`${prefix}.${index}.alt`} bind:value={entry.alt} />
						</Field>
						{#if caption}
							<div class="wide">
								<Field label="说明" error={errors[`${prefix}.${index}.caption`]}>
									<Input name={`${prefix}.${index}.caption`} bind:value={entry.caption} />
								</Field>
							</div>
						{/if}
					</div>
					<div class="tools">
						<Button variant="ghost" size="sm" icon={ArrowUp} label={`第 ${index + 1} 张前移`} disabled={index === 0} onclick={() => onmove(index, index - 1)} />
						<Button variant="ghost" size="sm" icon={ArrowDown} label={`第 ${index + 1} 张后移`} disabled={index === items.length - 1} onclick={() => onmove(index, index + 1)} />
						<Button variant="ghost" size="sm" danger icon={X} label={`移除第 ${index + 1} 张`} onclick={() => onremove(index)} />
					</div>
				</li>
			{/each}
		</ol>
	{/if}
	<div>
		<Button size="sm" icon={ImagePlus} name={prefix} onclick={() => (picking = true)}>{addLabel}</Button>
	</div>
</div>

<MediaPicker bind:open={picking} onpick={onadd} />

<style>
	.images {
		display: grid;
		gap: var(--s-3);
	}
	.rows {
		display: grid;
		gap: var(--s-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.row {
		display: grid;
		grid-template-columns: auto auto minmax(0, 1fr) auto;
		gap: var(--s-3);
		align-items: start;
		padding: var(--s-3);
		border: 1px solid var(--line);
		border-radius: var(--r-seal);
		background-color: color-mix(in oklab, var(--paper-hi) 55%, transparent);
	}
	.no {
		inline-size: 1.25rem;
		padding-block-start: 0.2rem;
		color: var(--ink-faint);
		font-size: var(--fs--1);
		text-align: end;
	}
	.fields {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
		gap: var(--s-2) var(--s-3);
	}
	.wide {
		grid-column: 1 / -1;
	}
	.fields :global(.mono input) {
		font-family: var(--f-mono);
		font-size: 0.8125rem;
	}
	.tools {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
	}
	@media (width < 40rem) {
		.row {
			grid-template-columns: auto minmax(0, 1fr);
		}
		.no,
		.tools {
			display: none;
		}
		.fields {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
