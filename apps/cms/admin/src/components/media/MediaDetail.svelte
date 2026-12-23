<script lang="ts">
import type { Media, MediaUsage } from '@bakablog/contract';
import Copy from '@lucide/svelte/icons/copy';
import ExternalLink from '@lucide/svelte/icons/external-link';
import Trash2 from '@lucide/svelte/icons/trash-2';
import { editPath, paths, revisionPath } from '../../lib/admin.svelte.ts';
import type { mediaLibrary } from '../../lib/media.svelte.ts';
import Feedback from '../Feedback.svelte';
import { bytes, fullTime, when } from '../time.ts';
import Button from '../ui/Button.svelte';
import { develop } from '../ui/motion.ts';
import Notice from '../ui/Notice.svelte';
import { ask, toast } from '../ui/overlays.svelte.ts';
import Waiting from '../ui/Waiting.svelte';

/** 一张媒体的详情：大图、尺寸与大小、站内路径、哪些内容引用了它，以及删除。 */
let { item, model }: { item: Media; model: ReturnType<typeof mediaLibrary> } = $props();

const kinds: Record<MediaUsage['kind'], string> = {
	post: '文章',
	about: '页面',
	settings: '设置',
	revision: '历史版本',
};
function href({ kind, id, trashed }: MediaUsage) {
	if (trashed) return paths.trash;
	if (kind === 'about') return paths.about;
	if (kind === 'settings') return paths.site;
	return kind === 'post' ? editPath(id) : revisionPath(id ?? '');
}
const references = $derived(model.selected === item.id ? model.references : null);
/** 现在就在用的；剩下的只在历史版本里还有。 */
const current = $derived(references?.filter(({ kind }) => kind !== 'revision') ?? []);
/** 点过删除却还有地方在用。 */
let refused = $state(false);

async function copy() {
	try {
		await navigator.clipboard.writeText(item.path);
		toast('路径已复制');
	} catch {
		toast('没能复制，请手动选中路径', 'warn');
	}
}

async function remove() {
	refused = false;
	// 打开详情之后，别处可能又用上或换掉了它，问之前重查一遍。
	if (!(await model.inspect(item.id)) || !references) return;
	refused = current.length > 0;
	if (refused) return;
	const past = references.map(({ label }) => `《${label}》`);
	const confirmed = await ask({
		title: `删除 ${item.filename}？`,
		message: `${past.length ? `${past.slice(0, 3).join('、')}${past.length > 3 ? `等 ${past.length} 篇` : ''}的历史版本里还有这张图，恢复到那些版本时会缺图。` : ''}文件会从媒体库删掉，不能恢复。`,
		confirm: '删除',
		danger: true,
	});
	if (confirmed && (await model.remove(item.id, past.length ? { history: 'ignore' } : {})))
		toast('已删除');
}
</script>

<div class="detail">
	<a class="preview" href={item.path} target="_blank" rel="noreferrer" title="在新标签页打开原图">
		<img src={item.path} alt={item.filename} width={item.width} height={item.height} {@attach develop} />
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
		{#if model.usage.error}
			<Feedback task={model.usage} retry={() => model.inspect(item.id)} />
		{:else if !references}
			<p class="muted appear"><Waiting /> 正在查</p>
		{:else if references.length}
			<ul class="appear">
				{#each references as reference, index (index)}
					<li>
						<span class="kind">{kinds[reference.kind]}</span>
						<a href={href(reference)}>{reference.label}</a>
						{#if reference.trashed}<span class="trashed">回收站</span>{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p class="muted appear">没有地方用到它。</p>
		{/if}
	</section>

	<Feedback task={model.action} quiet />
	{#if refused && current.length}
		<Notice tone="warn" title={`还有 ${current.length} 处在用这张图，先去那里换掉再删。`} />
	{/if}
	<div class="ops">
		<Button variant="ghost" size="sm" danger icon={Trash2} busy={model.usage.busy || model.action.busy} onclick={remove}>删除这张图</Button>
	</div>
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
		font-weight: 400;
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
		border-block-start: 1px solid var(--line);
	}
	h4 {
		color: var(--ink-soft);
		font-size: var(--fs--1);
		font-weight: 400;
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
		color: var(--ink);
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.trashed {
		color: var(--red);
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
