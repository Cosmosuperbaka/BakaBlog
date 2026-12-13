<script lang="ts">
import type { Media, MediaUsage } from '@bakablog/contract';
import Copy from '@lucide/svelte/icons/copy';
import ExternalLink from '@lucide/svelte/icons/external-link';
import Trash2 from '@lucide/svelte/icons/trash-2';
import { editPath, paths } from '../../lib/admin.svelte.ts';
import type { mediaLibrary } from '../../lib/media.svelte.ts';
import Feedback from '../Feedback.svelte';
import { bytes, fullTime, when } from '../time.ts';
import Button from '../ui/Button.svelte';
import { ask, toast } from '../ui/overlays.svelte.ts';
import Spinner from '../ui/Spinner.svelte';

/** 一张媒体的详情：大图、尺寸与大小、站内路径、哪些内容引用了它，以及删除。 */
let {
	item,
	model,
	deletable = true,
}: {
	item: Media;
	model: ReturnType<typeof mediaLibrary>;
	/** 选择器里只看不删。 */
	deletable?: boolean | undefined;
} = $props();

const kinds: Record<MediaUsage['kind'], string> = {
	post: '文章',
	note: '短记',
	album: '相册',
	project: '作品',
	page: '页面',
	settings: '站点设置',
};
const hrefs: Record<MediaUsage['kind'], (id: string | null) => string> = {
	post: (id) => (id ? editPath(id) : paths.posts),
	note: () => paths.notes,
	album: () => paths.albums,
	project: () => paths.projects,
	page: () => paths.pages,
	settings: () => paths.site,
};
const loaded = $derived(model.selected === item.id && !model.usage.busy && !model.usage.error);
const live = $derived(model.references.filter((reference) => !reference.trashed));

async function copy() {
	try {
		await navigator.clipboard.writeText(item.path);
		toast('路径已复制');
	} catch {
		toast('没能复制，请手动选中路径', 'warn');
	}
}

async function remove() {
	const used = loaded ? model.references.length : 0;
	if (
		await ask({
			title: `删除 ${item.filename}？`,
			message: used
				? `还有 ${used} 处内容引用它${live.length < used ? '（含回收站里的文章）' : ''}，删掉后那里的图会失效。服务器可能拒绝删除仍在使用的图片。`
				: '文件会从媒体库删掉，不能恢复。历史版本里引用它的地方也会失效。',
			confirm: '删除',
			danger: true,
		})
	) {
		if (await model.remove(item.id)) toast('已删除');
	}
}
</script>

<div class="detail">
	<a class="preview" href={item.path} target="_blank" rel="noreferrer" title="在新标签页打开原图">
		<img src={item.path} alt={item.filename} width={item.width} height={item.height} />
	</a>
	<h3 class="name">{item.filename}</h3>
	<dl class="facts">
		<div><dt>尺寸</dt><dd>{item.width} × {item.height}</dd></div>
		<div><dt>大小</dt><dd>{bytes(item.size)}</dd></div>
		<div><dt>格式</dt><dd>{item.mime.replace('image/', '').toUpperCase()}</dd></div>
		<div><dt>上传</dt><dd><time datetime={item.createdAt} title={fullTime(item.createdAt)}>{when(item.createdAt)}</time></dd></div>
	</dl>
	<div class="path">
		<code>{item.path}</code>
		<Button variant="ghost" size="sm" icon={Copy} label="复制路径" onclick={copy} />
		<Button variant="ghost" size="sm" icon={ExternalLink} label="打开原图" href={item.path} target="_blank" rel="noreferrer" />
	</div>

	<section class="refs" aria-label="引用">
		<h4>用在哪里</h4>
		{#if model.selected === item.id && model.usage.busy}
			<p class="muted"><Spinner size="0.8rem" /> 正在查</p>
		{:else if model.selected === item.id && model.usage.error}
			<Feedback task={model.usage} retry={() => model.inspect(item.id)} />
		{:else if loaded && model.references.length}
			<ul>
				{#each model.references as reference, index (index)}
					<li>
						<span class="kind">{kinds[reference.kind]}</span>
						<a href={hrefs[reference.kind](reference.id)}>{reference.label || '（无标题）'}</a>
						{#if reference.trashed}<span class="trashed">回收站</span>{/if}
					</li>
				{/each}
			</ul>
		{:else if loaded}
			<p class="muted">现在没有内容用到它，历史版本里可能还有。</p>
		{/if}
	</section>

	{#if deletable}
		<Feedback task={model.action} quiet />
		<div class="ops">
			<Button variant="ghost" size="sm" danger icon={Trash2} busy={model.action.busy} onclick={remove}>删除这张图</Button>
		</div>
	{/if}
</div>

<style>
	.detail {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--s-3);
		align-content: start;
		min-inline-size: 0;
	}
	.preview {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		place-items: center;
		max-block-size: 16rem;
		overflow: hidden;
		border-radius: var(--r-ctl);
		background:
			repeating-conic-gradient(var(--paper-lo) 0 25%, var(--paper-hi) 0 50%) 0 0 / 14px 14px;
		box-shadow: inset 0 0 0 1px var(--line);
	}
	.preview img {
		max-inline-size: 100%;
		max-block-size: 16rem;
		inline-size: auto;
		block-size: auto;
		object-fit: contain;
	}
	.name {
		font-size: var(--fs-0);
		font-weight: var(--w-serif);
		overflow-wrap: anywhere;
	}
	.facts {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--s-2) var(--s-3);
		margin: 0;
	}
	dt {
		color: var(--ink-soft);
		font-size: var(--fs--2);
		letter-spacing: 0.1em;
	}
	dd {
		margin: 0;
		font-size: var(--fs--1);
		font-variant-numeric: tabular-nums;
	}
	.path {
		display: flex;
		align-items: center;
		gap: 0.15rem;
		padding: 0.2rem 0.2rem 0.2rem 0.6rem;
		border-radius: var(--r-ctl);
		background: var(--paper-lo);
	}
	code {
		flex: 1;
		min-inline-size: 0;
		overflow: hidden;
		font-family: var(--f-mono);
		font-size: 0.75rem;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.refs {
		display: grid;
		gap: var(--s-2);
		padding-block-start: var(--s-3);
		border-block-start: 1px solid var(--gold-line);
	}
	h4 {
		color: var(--ink-soft);
		font-size: var(--fs--1);
		font-weight: var(--w-serif);
		letter-spacing: 0.2em;
	}
	ul {
		display: grid;
		gap: 0.35rem;
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: var(--fs--1);
	}
	li {
		display: flex;
		align-items: baseline;
		gap: var(--s-2);
	}
	.kind {
		flex: none;
		color: var(--ink-soft);
		font-size: var(--fs--2);
	}
	li a {
		min-inline-size: 0;
		overflow: hidden;
		color: var(--link);
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.trashed {
		color: var(--cinnabar);
		font-size: var(--fs--2);
	}
	.muted {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	.ops {
		display: flex;
		justify-content: flex-start;
	}
</style>
