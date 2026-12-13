<script lang="ts">
import { mediaMimeSchema } from '@bakablog/contract';
import ImageUp from '@lucide/svelte/icons/image-up';
import X from '@lucide/svelte/icons/x';
import type { uploadQueue } from '../../lib/media.svelte.ts';
import { bytes } from '../time.ts';
import Button from '../ui/Button.svelte';

/**
 * 上传区：拖进来或点按钮选文件，下面逐个列出进度、失败原因，排队与上传中的可以取消。
 * 只收媒体库认得的图片格式，别的文件当场说明，不送去服务器。
 */
let {
	queue,
	compact = false,
}: {
	queue: ReturnType<typeof uploadQueue>;
	compact?: boolean | undefined;
} = $props();

const accepted: readonly string[] = mediaMimeSchema.options;
let input: HTMLInputElement;
let over = $state(false);
let rejected = $state<string[]>([]);
const finished = $derived(
	queue.items.some((item) => item.status !== 'queued' && item.status !== 'uploading'),
);

function take(files: Iterable<File>) {
	const list = [...files];
	rejected = list.filter((file) => !accepted.includes(file.type)).map((file) => file.name);
	void queue.enqueue(list.filter((file) => accepted.includes(file.type)));
}

const statusText = {
	queued: '排队中',
	uploading: '上传中',
	done: '已上传',
	cancelled: '已取消',
	failed: '没传上去',
} as const;
</script>

<div class="uploader" class:compact>
	<div
		class="drop"
		class:over
		role="group"
		aria-label="上传图片"
		ondragenter={(event) => {
			event.preventDefault();
			over = true;
		}}
		ondragover={(event) => event.preventDefault()}
		ondragleave={(event) => {
			if (!event.currentTarget.contains(event.relatedTarget as Node)) over = false;
		}}
		ondrop={(event) => {
			event.preventDefault();
			over = false;
			if (event.dataTransfer?.files.length) take(event.dataTransfer.files);
		}}
	>
		<ImageUp size={compact ? 18 : 22} strokeWidth={1.5} aria-hidden="true" />
		<p>把图片拖到这里，或者</p>
		<Button size="sm" onclick={() => input.click()}>选择文件</Button>
		<span class="hint">PNG、JPEG、WebP、AVIF、GIF</span>
		<input bind:this={input} type="file" multiple accept={accepted.join(',')} hidden onchange={() => {
			if (input.files) take(input.files);
			input.value = '';
		}} />
	</div>

	{#if rejected.length}
		<p class="rejected" role="alert">{rejected.join('、')} 不是媒体库支持的图片格式，没有上传。</p>
	{/if}

	{#if queue.items.length}
		<ul class="queue" aria-label="上传队列">
			{#each queue.items as item, index (index)}
				<li data-status={item.status}>
					<span class="file">{item.file.name}</span>
					<span class="size">{bytes(item.file.size)}</span>
					<span class="state" aria-live="polite">
						{statusText[item.status]}{#if item.status === 'uploading'} {Math.round(item.progress * 100)}%{/if}
					</span>
					{#if item.status === 'queued' || item.status === 'uploading'}
						<Button variant="ghost" size="sm" icon={X} label={`取消上传 ${item.file.name}`} onclick={() => item.cancel()} />
					{:else}
						<span></span>
					{/if}
					<span class="bar" aria-hidden="true"><span style:transform={`scaleX(${item.status === 'done' ? 1 : item.progress})`}></span></span>
					{#if item.error}
						<span class="error">{item.error.fields.file ?? item.error.message}</span>
					{/if}
				</li>
			{/each}
		</ul>
		{#if finished}
			<div class="tail"><Button variant="ghost" size="sm" onclick={queue.clear}>清掉已结束的</Button></div>
		{/if}
	{/if}
</div>

<style>
	.uploader {
		display: grid;
		gap: var(--s-2);
	}
	.drop {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: var(--s-2) var(--s-3);
		padding: var(--s-4);
		border: 1px dashed var(--gold-line);
		border-radius: var(--r-sheet);
		background: var(--paper-hi);
		color: var(--ink-soft);
		transition:
			background-color var(--t-2) var(--ease-out),
			border-color var(--t-2) var(--ease-out);
	}
	.compact .drop {
		padding: var(--s-3);
	}
	.drop.over {
		border-style: solid;
		border-color: var(--ultramarine);
		background: var(--tint-info);
		color: var(--ink);
	}
	.drop p {
		font-size: var(--fs--1);
	}
	.hint {
		color: var(--ink-faint);
		font-size: var(--fs--2);
		letter-spacing: 0.04em;
	}
	.compact .hint {
		display: none;
	}
	.rejected,
	.error {
		color: var(--cinnabar);
		font-size: var(--fs--1);
	}
	.queue {
		display: grid;
		gap: 1px;
		margin: 0;
		padding: 0;
		list-style: none;
		border: 1px solid var(--line);
		border-radius: var(--r-ctl);
		background: var(--line);
		overflow: hidden;
	}
	li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto auto 2rem;
		align-items: center;
		gap: 0.2rem var(--s-3);
		padding: 0.4rem var(--s-2) 0.5rem var(--s-3);
		background: var(--paper-hi);
		font-size: var(--fs--1);
	}
	.file {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.size,
	.state {
		color: var(--ink-soft);
		font-size: var(--fs--2);
		font-variant-numeric: tabular-nums;
	}
	[data-status='done'] .state {
		color: var(--malachite);
	}
	[data-status='failed'] .state {
		color: var(--cinnabar);
	}
	.bar {
		grid-column: 1 / -1;
		block-size: 2px;
		border-radius: 1px;
		background: var(--line);
		overflow: hidden;
	}
	.bar span {
		display: block;
		block-size: 100%;
		background: var(--ultramarine);
		transform-origin: left;
		transition: transform var(--t-2) var(--ease-out);
	}
	[data-status='done'] .bar span {
		background: var(--malachite);
	}
	[data-status='failed'] .bar span,
	[data-status='cancelled'] .bar span {
		background: var(--ink-faint);
	}
	.error {
		grid-column: 1 / -1;
	}
	.tail {
		display: flex;
		justify-content: flex-end;
	}
</style>
