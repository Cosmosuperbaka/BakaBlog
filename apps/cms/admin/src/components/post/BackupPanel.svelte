<script lang="ts">
import HardDriveDownload from '@lucide/svelte/icons/hard-drive-download';
import Trash2 from '@lucide/svelte/icons/trash-2';
import Undo2 from '@lucide/svelte/icons/undo-2';
import type { postEditor } from '../../lib/post-editor.svelte.ts';
import { fullTime, when } from '../time.ts';
import Button from '../ui/Button.svelte';
import { flow, fold, leave } from '../ui/motion.ts';
import { ask } from '../ui/overlays.svelte.ts';
import { fieldLabels } from './fields.ts';

/**
 * 打开文章时发现的本地备份：按保存时间倒序列出，每份可以恢复或丢弃。
 * 处理完（或选择先不管）之前不让编辑，免得新改动和备份搅在一起。
 */
let { model }: { model: ReturnType<typeof postEditor> } = $props();

const { post } = $derived(model);

async function discard(key: string, name: string) {
	if (
		await ask({
			title: '丢弃这份备份？',
			message: `${name}会从本机删除，不能找回。`,
			confirm: '丢弃',
			danger: true,
		})
	)
		model.discardBackup(key);
}
</script>

<section class="backups" transition:fold aria-labelledby="backup-title">
	<header>
		<span class="mark" aria-hidden="true"><HardDriveDownload size={18} strokeWidth={1.7} /></span>
		<div>
			{#if post}
				<h2 id="backup-title">本机还留着这篇文章的修改</h2>
				<p>上次没来得及更新到服务器，或者在别的标签页里改过。可以恢复到当前版本上，也可以丢弃。</p>
			{:else}
				<h2 id="backup-title">本机还留着没写完的新文章</h2>
				<p>上次没写标题，或者没连上服务器，只存在了这台电脑上。可以接着写，也可以丢弃。</p>
			{/if}
		</div>
	</header>
	<ol class="list" {@attach flow}>
		{#each model.backups as backup, index (backup.key)}
			{@const name = backup.version ? `序号 ${backup.version} 上的修改` : backup.title ? `《${backup.title}》` : '还没写标题的文章'}
			<li class="item" out:leave>
				<span class="seq" aria-hidden="true">{index + 1}</span>
				<div class="info">
					<p class="title">
						{name}
						<time datetime={backup.savedAt} title={fullTime(backup.savedAt)}>保存于 {when(backup.savedAt)}</time>
					</p>
					<p class="fields">
						{post ? '改过' : '写了'}：{#each fieldLabels(backup.fields.local) as name (name)}<span class="chip">{name}</span>{:else}<span class="none">没有可恢复的改动</span>{/each}
					</p>
					{#if backup.fields.overwritten.length}
						<p class="warn">之后服务器上也改了{fieldLabels(backup.fields.overwritten).join('、')}，恢复会用这份备份覆盖它们。</p>
					{/if}
				</div>
				<div class="ops">
					<Button size="sm" variant="primary" icon={Undo2} onclick={() => model.recoverBackup(backup.key)}>恢复</Button>
					<Button size="sm" variant="ghost" danger icon={Trash2} onclick={() => discard(backup.key, name)}>丢弃</Button>
				</div>
			</li>
		{/each}
	</ol>
	<footer>
		<Button size="sm" variant="ghost" onclick={model.skipBackups}>先不处理，{post ? '编辑当前版本' : '另写一篇'}</Button>
		<span>备份会留在本机，下次打开再问。</span>
	</footer>
</section>

<style>
	.backups {
		display: grid;
		gap: var(--s-3);
		padding: var(--s-4) var(--s-5);
		border: 1px solid color-mix(in oklab, var(--ochre) 40%, var(--line));
		border-inline-start: 3px solid var(--ochre);
		background: linear-gradient(var(--tint-warn), var(--tint-warn)), var(--paper);
	}
	header {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: var(--s-3);
	}
	.mark {
		color: color-mix(in oklab, var(--ochre) 75%, var(--ink));
		padding-block-start: 0.15rem;
	}
	h2 {
		font-size: var(--fs-1);
		font-weight: 900;
		letter-spacing: 0.08em;
	}
	header p,
	footer span {
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	.list {
		display: grid;
		gap: 1px;
		margin: 0;
		padding: 0;
		list-style: none;
		border: 1px solid var(--line);
		background: var(--line);
		overflow: hidden;
	}
	.item {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: var(--s-3);
		padding: var(--s-3) var(--s-4);
		background: var(--paper-hi);
	}
	.seq {
		display: grid;
		place-items: center;
		inline-size: 1.6rem;
		block-size: 1.6rem;
		border: 1px solid var(--line);
		border-radius: 50%;
		color: var(--ink-soft);
		font-size: var(--fs--2);
		font-variant-numeric: tabular-nums;
	}
	.info {
		display: grid;
		gap: 0.3rem;
		min-inline-size: 0;
	}
	.title {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.25rem var(--s-3);
	}
	time {
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	.fields {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.3rem;
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	.chip {
		padding: 0.05rem 0.5rem;
		background: var(--hover);
		color: var(--ink);
	}
	.none {
		color: var(--ink-faint);
	}
	.warn {
		color: var(--red);
		font-size: var(--fs--1);
	}
	.ops {
		display: flex;
		gap: var(--s-1);
	}
	footer {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--s-2);
	}
	@media (width < 48rem) {
		.item {
			grid-template-columns: auto minmax(0, 1fr);
		}
		.ops {
			grid-column: 2;
		}
	}
</style>
