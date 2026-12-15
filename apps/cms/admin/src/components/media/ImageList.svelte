<script lang="ts">
import ArrowDown from '@lucide/svelte/icons/arrow-down';
import ArrowUp from '@lucide/svelte/icons/arrow-up';
import ImagePlus from '@lucide/svelte/icons/image-plus';
import Replace from '@lucide/svelte/icons/replace';
import X from '@lucide/svelte/icons/x';
import { mediaIndex } from '../../lib/media-index.svelte.ts';
import Button from '../ui/Button.svelte';
import Field from '../ui/Field.svelte';
import Input from '../ui/Input.svelte';
import MediaPicker from './MediaPicker.svelte';
import Thumb from './Thumb.svelte';

type Entry = { mediaId: string; alt: string; caption?: string };

/**
 * 一组可以增删、排序的图片（短记配图、相册照片）。图在左、文字在右，
 * 图从统一的选图对话框里挑或当场上传，点缩略图可以换一张；不再手填媒体 ID。
 * 字段名按接口的路径写成 <prefix>.<序号>.<字段>，出错时能从提示里直接定位。
 */
let {
	items,
	prefix,
	caption = false,
	errors = {},
	addLabel = '添加图片',
	max,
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
	/** 最多几张，取自契约里对应字段的上限；满了就不能再添加。 */
	max?: number | undefined;
	/** 新挑的图，按选的先后给出，页面负责生成带默认值的条目。 */
	onadd: (ids: string[]) => void;
	onmove: (from: number, to: number) => void;
	onremove: (index: number) => void;
} = $props();

const room = $derived(max === undefined ? undefined : Math.max(0, max - items.length));
const full = $derived(room === 0);
let picking = $state(false);
let replacing = $state<number | null>(null);
let replacingOpen = $state(false);

function replace(index: number) {
	replacing = index;
	replacingOpen = true;
}
</script>

<div class="images">
	{#if items.length}
		<ol class="rows">
			{#each items as entry, index (index)}
				{@const missing = !mediaIndex.find(entry.mediaId) && mediaIndex.ready}
				<li class="row">
					<span class="no num" aria-hidden="true">{index + 1}</span>
					<button
						type="button"
						class="pick"
						name={`${prefix}.${index}.mediaId`}
						aria-label={`换第 ${index + 1} 张图`}
						aria-describedby={errors[`${prefix}.${index}.mediaId`] || missing ? `${prefix}-${index}-error` : undefined}
						onclick={() => replace(index)}
					>
						<Thumb id={entry.mediaId} size="5rem" />
						<span class="swap" aria-hidden="true"><Replace size={14} strokeWidth={1.8} />换图</span>
					</button>
					<div class="fields">
						<Field label="替代文字" error={errors[`${prefix}.${index}.alt`]}>
							<Input name={`${prefix}.${index}.alt`} bind:value={entry.alt} />
						</Field>
						{#if caption}
							<Field label="说明" error={errors[`${prefix}.${index}.caption`]}>
								<Input name={`${prefix}.${index}.caption`} bind:value={entry.caption} />
							</Field>
						{/if}
						{#if errors[`${prefix}.${index}.mediaId`] || missing}
							<p class="error wide" id={`${prefix}-${index}-error`} role="alert">{errors[`${prefix}.${index}.mediaId`] ?? '媒体库里找不到这张图，换一张吧。'}</p>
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
	{#if errors[prefix]}<p class="error" id={`${prefix}-error`} role="alert">{errors[prefix]}</p>{/if}
	<div class="add">
		<Button
			size="sm"
			icon={ImagePlus}
			name={prefix}
			disabled={full}
			aria-describedby={errors[prefix] ? `${prefix}-error` : undefined}
			onclick={() => (picking = true)}>{addLabel}</Button
		>
		{#if full}<span class="limit">已经有 {max} 张，是上限了，要加新的请先移除几张。</span>{/if}
	</div>
</div>

<MediaPicker bind:open={picking} multiple max={room} title={addLabel} onpick={(picked) => onadd(picked.map((media) => media.id))} />
<MediaPicker
	bind:open={replacingOpen}
	title="换一张图"
	initial={replacing === null ? null : (items[replacing]?.mediaId ?? null)}
	onpick={([picked]) => {
		const entry = replacing === null ? undefined : items[replacing];
		if (entry && picked) entry.mediaId = picked.id;
	}}
/>

<style>
	.images {
		display: grid;
		gap: var(--s-3);
	}
	.add {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--s-2) var(--s-3);
	}
	.limit {
		color: var(--ink-soft);
		font-size: var(--fs--1);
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
		grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
		gap: var(--s-2) var(--s-3);
	}
	.wide {
		grid-column: 1 / -1;
	}
	.error {
		margin: 0;
		color: var(--cinnabar);
		font-size: var(--fs--1);
	}
	.pick {
		position: relative;
		display: block;
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.pick:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
		border-radius: var(--r-seal);
	}
	/* 悬停或聚焦时罩一层「换图」，告诉人这里可以点。 */
	.swap {
		position: absolute;
		inset: 0;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 0.15rem;
		border-radius: var(--r-seal);
		background-color: rgb(26 22 16 / 0.55);
		color: var(--chalk-hi);
		font-size: var(--fs--2);
		opacity: 0;
		transition: opacity var(--t-1) var(--ease-out);
	}
	.pick:hover .swap,
	.pick:focus-visible .swap {
		opacity: 1;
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
