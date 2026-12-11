<script lang="ts">
import type { Channel, MediaRef, Post, PostRevision, PostUpdate } from '@bakablog/contract';
import { onMount } from 'svelte';
import MarkdownEditor from '../components/MarkdownEditor.svelte';
import MediaPicker from '../components/MediaPicker.svelte';
import TagInput from '../components/TagInput.svelte';
import { api, describe } from '../lib/api.ts';
import { formatDateTime } from '../lib/format.ts';
import { findMedia, loadMedia } from '../lib/media.svelte.ts';
import { confirm, guardLeave, navigate, toast } from '../lib/state.svelte.ts';

const { id }: { id: string | null } = $props();

interface Draft {
	title: string;
	slug: string;
	summary: string;
	channel: Channel;
	tags: string[];
	seriesName: string;
	seriesOrder: number;
	cover: MediaRef | null;
	body: string;
	pinned: boolean;
}
const blank = (): Draft => ({
	title: '',
	slug: '',
	summary: '',
	channel: 'life',
	tags: [],
	seriesName: '',
	seriesOrder: 1,
	cover: null,
	body: '',
	pinned: false,
});
const fromPost = (post: Post): Draft => ({
	title: post.title,
	slug: post.slug,
	summary: post.summary,
	channel: post.channel,
	tags: [...post.tags],
	seriesName: post.series?.name ?? '',
	seriesOrder: post.series?.order ?? 1,
	cover: post.cover,
	body: post.body,
	pinned: post.pinned,
});
const toFields = (draft: Draft) => ({
	title: draft.title.trim(),
	slug: draft.slug.trim(),
	summary: draft.summary.trim(),
	channel: draft.channel,
	tags: draft.tags,
	series: draft.seriesName.trim()
		? { name: draft.seriesName.trim(), order: draft.seriesOrder }
		: null,
	cover: draft.cover,
	body: draft.body,
	pinned: draft.pinned,
});

let post = $state<Post | null>(null);
let draft = $state<Draft>(blank());
let baseline = $state(JSON.stringify(toFields(blank())));
// 组件随路由重建，id 在生命周期内不变。
// svelte-ignore state_referenced_locally
let ready = $state(id === null);
let busy = $state<'' | 'save' | 'publish'>('');
let justSaved = $state(false);
let tagSuggestions = $state<string[]>([]);
let pickingCover = $state(false);

const dirty = $derived(JSON.stringify(toFields(draft)) !== baseline);
const published = $derived(post?.status === 'published');
const coverMedia = $derived(draft.cover ? findMedia(draft.cover.mediaId) : undefined);

function adopt(next: Post) {
	post = next;
	draft = fromPost(next);
	baseline = JSON.stringify(toFields(draft));
}

onMount(() => {
	guardLeave(() => dirty);
	api
		.tags()
		.then((result) => (tagSuggestions = result.items.map((item) => item.tag)))
		.catch(() => {});
	loadMedia().catch(() => {});
	if (id)
		api
			.post(id)
			.then((result) => {
				adopt(result);
				ready = true;
			})
			.catch((error) => {
				toast(describe(error), 'error');
				navigate('/posts', { force: true, replace: true });
			});
	return () => guardLeave(null);
});

/** 保存并返回最新的文章；失败时已经提示过，返回 null。 */
async function persist(): Promise<Post | null> {
	const fields = toFields(draft);
	if (!fields.title) {
		toast('先给文章起个标题。', 'error');
		return null;
	}
	try {
		if (!post) {
			const { slug, ...rest } = fields;
			const created = await api.createPost(slug ? { ...rest, slug } : rest);
			adopt(created);
			navigate(`/posts/${created.id}`, { force: true, replace: true });
			return created;
		}
		if (!dirty) return post;
		const before = JSON.parse(baseline) as Record<string, unknown>;
		const patch: Record<string, unknown> = {};
		for (const [key, value] of Object.entries(fields))
			if (JSON.stringify(value) !== JSON.stringify(before[key])) patch[key] = value;
		const updated = await api.updatePost(post.id, patch as PostUpdate);
		adopt(updated);
		return updated;
	} catch (error) {
		toast(describe(error), 'error');
		return null;
	}
}

async function save() {
	if (busy) return;
	busy = 'save';
	const saved = await persist();
	busy = '';
	if (saved) {
		justSaved = true;
		setTimeout(() => (justSaved = false), 1600);
	}
}

async function setPublished(next: boolean) {
	if (busy) return;
	busy = 'publish';
	try {
		const saved = await persist();
		if (!saved) return;
		adopt(next ? await api.publishPost(saved.id) : await api.unpublishPost(saved.id));
		toast(next ? '已发布。' : '已撤回为草稿。');
	} catch (error) {
		toast(describe(error), 'error');
	} finally {
		busy = '';
	}
}

async function remove() {
	if (!post) return;
	const ok = await confirm({
		title: '删除这篇文章？',
		body: `《${post.title}》和它的历史版本会一起删除，无法恢复。`,
		action: '删除',
		danger: true,
	});
	if (!ok) return;
	try {
		await api.deletePost(post.id);
		toast('已删除。');
		navigate('/posts', { force: true });
	} catch (error) {
		toast(describe(error), 'error');
	}
}

// ── 历史版本 ──
let historyDialog = $state<HTMLDialogElement>();
let revisions = $state<PostRevision[] | null>(null);
async function openHistory() {
	if (!post) return;
	revisions = null;
	historyDialog?.showModal();
	try {
		revisions = (await api.revisions(post.id)).items;
	} catch (error) {
		toast(describe(error), 'error');
		historyDialog?.close();
	}
}
async function restore(revision: PostRevision) {
	if (!post) return;
	historyDialog?.close();
	const ok = await confirm({
		title: '恢复到这个版本？',
		body: `标题和正文会回到 ${formatDateTime(revision.createdAt)} 保存时的样子。${dirty ? '现在没保存的改动会丢掉。' : ''}`,
		action: '恢复',
	});
	if (!ok) return;
	try {
		adopt(await api.restoreRevision(post.id, revision.id));
		toast('已恢复。');
	} catch (error) {
		toast(describe(error), 'error');
	}
}

function onKey(event: KeyboardEvent) {
	if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
		event.preventDefault();
		save();
	}
}
</script>

<svelte:window onkeydown={onKey} />

{#if !ready}
	<p class="loading">正在打开文章…</p>
{:else}
	<div class="page wide" data-channel={draft.channel}>
		<header class="topbar">
			<a class="btn quiet small" href="/posts">‹ 文章</a>
			<span class="state">
				{#if !post}
					<span class="badge draft">新文章</span>
				{:else if published}
					<span class="badge published">已发布</span>
				{:else}
					<span class="badge draft">草稿</span>
				{/if}
				<span class="soft small" aria-live="polite">
					{#if justSaved}已保存{:else if dirty}有未保存的改动{:else if post}保存于 {formatDateTime(post.updatedAt)}{/if}
				</span>
			</span>
			<div class="actions">
				{#if post}
					<button class="btn quiet small" onclick={openHistory}>历史版本</button>
					<button class="btn quiet small danger" onclick={remove}>删除</button>
				{/if}
				<button class="btn" onclick={save} disabled={Boolean(busy) || (Boolean(post) && !dirty)}>
					{busy === 'save' ? '正在保存…' : '保存'}
				</button>
				{#if published}
					<button class="btn" onclick={() => setPublished(false)} disabled={Boolean(busy)}>撤回</button>
				{:else}
					<button class="btn primary" onclick={() => setPublished(true)} disabled={Boolean(busy)}>
						{busy === 'publish' ? '正在发布…' : '发布'}
					</button>
				{/if}
			</div>
		</header>

		<div class="layout">
			<div class="writing">
				<input
					class="title-input"
					bind:value={draft.title}
					placeholder="标题"
					maxlength="120"
					aria-label="标题"
				/>
				<MarkdownEditor bind:value={draft.body} placeholder="用 Markdown 写正文。图片可以直接粘贴或拖进来。" />
			</div>

			<aside class="sidebar form">
				<div class="field">
					<span class="label">栏目</span>
					<div class="segmented" role="group" aria-label="栏目">
						<button type="button" data-channel="life" aria-pressed={draft.channel === 'life'} onclick={() => (draft.channel = 'life')}>生活</button>
						<button type="button" data-channel="tech" aria-pressed={draft.channel === 'tech'} onclick={() => (draft.channel = 'tech')}>技术</button>
					</div>
				</div>

				<div class="field">
					<label for="slug">网址里的名字</label>
					<input id="slug" class="input mono" bind:value={draft.slug} placeholder="my-first-post" maxlength="96" />
					<p class="hint">小写英文、数字和连字符。{post ? '' : '留空会自动生成。'}{published ? '改了以后旧链接会失效。' : ''}</p>
				</div>

				<div class="field">
					<label for="summary">摘要</label>
					<textarea id="summary" class="input" bind:value={draft.summary} maxlength="300" rows="3"></textarea>
					<p class="hint">显示在目录、搜索结果和分享卡片上。</p>
				</div>

				<div class="field">
					<span class="label">标签</span>
					<TagInput bind:value={draft.tags} suggestions={tagSuggestions} />
				</div>

				<div class="field">
					<label for="series">系列</label>
					<div class="series">
						<input id="series" class="input" bind:value={draft.seriesName} placeholder="不属于系列就留空" maxlength="60" />
						{#if draft.seriesName.trim()}
							<label class="order">
								<span class="soft small">第</span>
								<input class="input num" type="number" min="1" bind:value={draft.seriesOrder} aria-label="在系列里的次序" />
								<span class="soft small">篇</span>
							</label>
						{/if}
					</div>
				</div>

				<div class="field">
					<span class="label">封面</span>
					{#if draft.cover}
						<div class="cover">
							{#if coverMedia}
								<img src={coverMedia.path} alt="" />
							{:else}
								<p class="hint">已选封面。</p>
							{/if}
							<input class="input" bind:value={draft.cover.alt} placeholder="描述一下这张图" maxlength="200" aria-label="封面的文字描述" />
							<div class="cover-tools">
								<button type="button" class="btn small" onclick={() => (pickingCover = true)}>换一张</button>
								<button type="button" class="btn small quiet" onclick={() => (draft.cover = null)}>移除</button>
							</div>
						</div>
					{:else}
						<button type="button" class="btn" onclick={() => (pickingCover = true)}>选封面</button>
					{/if}
				</div>

				<label class="check">
					<input type="checkbox" bind:checked={draft.pinned} />
					<span>置顶<span class="hint block">在首页目录最前面显示。</span></span>
				</label>
			</aside>
		</div>
	</div>

	<MediaPicker
		bind:open={pickingCover}
		onpick={(media) => (draft.cover = { mediaId: media.id, alt: draft.cover?.alt ?? '' })}
	/>

	<dialog class="modal" bind:this={historyDialog}>
		<div class="modal-body">
			<h2>历史版本</h2>
			<p class="hint">每次保存都会留下一份标题和正文。</p>
			{#if !revisions}
				<p class="loading">正在读取…</p>
			{:else if revisions.length === 0}
				<p class="empty">还没有历史版本。</p>
			{:else}
				<ul class="rows revisions">
					{#each revisions as revision (revision.id)}
						<li class="row">
							<span class="grow">
								<span class="title">{revision.title}</span>
								<span class="meta">{formatDateTime(revision.createdAt)}　{revision.author}　{revision.body.replace(/\s/g, '').length} 字</span>
							</span>
							<button class="btn small" onclick={() => restore(revision)}>恢复</button>
						</li>
					{/each}
				</ul>
			{/if}
			<div class="modal-actions">
				<button class="btn" onclick={() => historyDialog?.close()}>关闭</button>
			</div>
		</div>
	</dialog>
{/if}

<style>
	.page.wide {
		max-width: 86rem;
	}
	.topbar {
		position: sticky;
		top: 0;
		z-index: 5;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.6rem 1rem;
		padding: 0.7rem 0;
		margin: -0.7rem 0 1.4rem;
		background: color-mix(in srgb, var(--paper) 88%, transparent);
		backdrop-filter: blur(8px);
		border-bottom: 1px solid var(--rule);
	}
	.state {
		display: flex;
		align-items: baseline;
		gap: 0.7rem;
	}
	.actions {
		margin-left: auto;
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 18rem;
		gap: 2.2rem;
		align-items: start;
	}
	.writing {
		display: grid;
		gap: 1rem;
		min-width: 0;
	}
	.title-input {
		border: 0;
		outline: 0;
		background: none;
		font-size: var(--step-4);
		font-weight: 900;
		line-height: 1.3;
		padding: 0;
		width: 100%;
		border-bottom: 1px solid transparent;
		transition: border-color var(--fast) ease;
	}
	.title-input:focus {
		border-bottom-color: var(--accent);
	}
	.title-input::placeholder {
		color: var(--rule);
	}
	.sidebar {
		position: sticky;
		top: 4.5rem;
	}
	.series {
		display: grid;
		gap: 0.5rem;
	}
	.order {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.order .input {
		width: 5rem;
	}
	.cover {
		display: grid;
		gap: 0.5rem;
	}
	.cover img {
		border-radius: 6px;
		max-height: 10rem;
		object-fit: cover;
		width: 100%;
	}
	.cover-tools {
		display: flex;
		gap: 0.4rem;
	}
	.block {
		display: block;
	}
	.revisions {
		max-height: 50dvh;
		overflow-y: auto;
	}
	.revisions .grow {
		display: grid;
	}
	@media (max-width: 64em) {
		.layout {
			grid-template-columns: minmax(0, 1fr);
		}
		.sidebar {
			position: static;
		}
	}
</style>
