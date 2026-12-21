<script lang="ts">
import type { LintIssue } from '@bakablog/contract';
import { lintPost } from '@bakablog/markdown/lint';
import { measureText } from '@bakablog/markdown/stats';
import X from '@lucide/svelte/icons/x';
import { onMount, untrack } from 'svelte';
import Body from '../components/Body.svelte';
import Feedback from '../components/Feedback.svelte';
import BackupPanel from '../components/post/BackupPanel.svelte';
import CheckPanel from '../components/post/CheckPanel.svelte';
import ConflictPanel from '../components/post/ConflictPanel.svelte';
import Meta from '../components/post/Meta.svelte';
import PublishBox from '../components/post/PublishBox.svelte';
import Revisions from '../components/post/Revisions.svelte';
import SaveStatus from '../components/post/SaveStatus.svelte';
import { statusBadge, statusLabel } from '../components/status.ts';
import Badge from '../components/ui/Badge.svelte';
import Button from '../components/ui/Button.svelte';
import EmptyState from '../components/ui/EmptyState.svelte';
import { flow, fold, glide } from '../components/ui/motion.ts';
import Notice from '../components/ui/Notice.svelte';
import { ask, toast } from '../components/ui/overlays.svelte.ts';
import Segmented from '../components/ui/Segmented.svelte';
import Skeleton from '../components/ui/Skeleton.svelte';
import { currentSection, outline } from '../editor/outline.ts';
import type { EditorMode } from '../editor/types.ts';
import { paths, revisionPath } from '../lib/admin.svelte.ts';
import { admin } from '../lib/app.ts';
import { siteIndex } from '../lib/site-index.svelte.ts';

const { model, load, close } = admin.openEditor();
model.watch();
onMount(() => {
	void load();
	return close;
});

const form = $derived(model.form);
const post = $derived(model.post);
const revisions = admin.route.page === 'revisions';
// 历史版本页里点另一个版本，页面不重来，只取那一版；第一次由 load 一并读好。
let viewing = admin.route.revisionId;
$effect(() => {
	const next = admin.route.revisionId;
	if (!revisions || next === viewing) return;
	viewing = next;
	untrack(() => void model.view(next));
});
/** 冲突与本地备份要先处理，处理前不让写。 */
const locked = $derived(model.status === 'conflict' || model.backups.length > 0);
const errors = $derived({ ...model.saving.fields, ...model.action.fields });
const published = $derived(post?.status === 'published');
const badge = $derived(statusBadge[post?.status ?? 'draft']);

let offline = $state(typeof navigator !== 'undefined' && !navigator.onLine);
let body = $state<Body>();
let previewing = $state(false);
let line = $state(1);

/* ── 编辑方式记在本机，下次打开照旧 ── */
const modeKey = 'bakablog:admin:editor-mode';
let mode = $state<EditorMode>(localStorage.getItem(modeKey) === 'source' ? 'source' : 'visual');
$effect(() => localStorage.setItem(modeKey, mode));
const modes: { value: EditorMode; label: string }[] = [
	{ value: 'visual', label: '可视' },
	{ value: 'source', label: 'Markdown' },
];

/* ── 窄屏上文章设置收成抽屉；里面的字段出错时自己打开，报错才定位得到 ── */
let settings = $state(false);
$effect(() => {
	if (Object.keys(errors).some((key) => key !== 'title' && key !== 'body')) settings = true;
});

/* ── 目录、字数与发布前检查：停笔一会儿再算；服务器复核过就以复核结果为准 ── */
let live = $state.raw<LintIssue[]>([]);
let sections = $state.raw(outline(''));
let stats = $state.raw({ words: 0, readingMinutes: 1 });
$effect(() => {
	const text = form.body;
	const timer = setTimeout(() => {
		sections = outline(text);
		stats = measureText(text);
	}, 160);
	return () => clearTimeout(timer);
});
$effect(() => {
	const input = { summary: form.summary, tags: [...form.tags], body: form.body };
	const context = {
		mediaPaths: siteIndex.mediaPaths,
		postSlugs: new Set([...siteIndex.postSlugs, form.slug]),
	};
	if (!siteIndex.ready) return;
	const timer = setTimeout(() => (live = lintPost(input, context)), 500);
	return () => clearTimeout(timer);
});
const section = $derived(currentSection(sections, line));
const issues = $derived(model.check ? model.check.issues : live);
const blocking = $derived(issues.filter((issue) => issue.level === 'error').length);

const synced = $derived.by(() => {
	if (!post) return '';
	if (model.status === 'idle') return published ? '与已发布的一致' : '已同步到草稿';
	if (model.status === 'unpublished') return '修改只在本机';
	return '';
});

/** 草稿的自动保存不逐次刷新首页的数字；会改变状态与待更新数的动作才刷新。 */
async function counted(work: Promise<boolean>) {
	const done = await work;
	if (done) void admin.summary.load();
	return done;
}
/** 保存快捷键：草稿立即保存，已发布文章就是「更新」。 */
function commit() {
	if (locked) return;
	if (published) void update();
	else void model.save();
}
async function update() {
	if (await counted(model.updatePublished())) toast('已更新，部署后读者就能看到');
}
async function publish() {
	if (
		blocking &&
		!(await ask({
			title: '还有问题没改，仍然发布？',
			message: `发布前检查发现 ${blocking} 处要改的地方。`,
			confirm: '仍然发布',
			danger: true,
		}))
	)
		return;
	if (await counted(model.publish())) toast('已发布，部署后读者就能看到');
}

function onkeydown(event: KeyboardEvent) {
	if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 's') {
		// 正文里的保存键由编辑器自己接，这里管标题与右栏。
		if (event.defaultPrevented) return;
		event.preventDefault();
		commit();
	}
}
</script>

<svelte:window {onkeydown} ononline={() => (offline = false)} onoffline={() => (offline = true)} />

{#if revisions}
	<div class="plain"><Revisions {model} /></div>
{:else if admin.route.id && !post}
	<div class="plain">
		{#if model.loading.error}
			<Feedback task={model.loading} retry={load} />
			<EmptyState title="打不开这篇文章" description="它可能已经移进回收站，或者地址写错了。">
				{#snippet actions()}<Button href={paths.posts}>回到文章列表</Button>{/snippet}
			</EmptyState>
		{:else}
			<Skeleton block="24rem" label="正在打开文章" />
		{/if}
	</div>
{:else}
	<div class="edit enter">
		<header class="bar" data-own-motion>
			<a class="back" href={paths.posts}>← 文章</a>
			<span class="brand" aria-hidden="true">BakaBlog</span>
			<Badge tone={badge.tone} solid={badge.solid}>{statusLabel[post?.status ?? 'draft']}</Badge>
			<SaveStatus status={model.status} saved={post?.updatedAt} {offline} created={!!post} />
			<div class="actions">
				<Segmented size="sm" label="编辑方式" options={modes} bind:value={mode} />
				<Button size="sm" onclick={() => (previewing = true)}>预览</Button>
				<span class="narrow"><Button size="sm" aria-expanded={settings} onclick={() => (settings = !settings)}>设置</Button></span>
				{#if published}
					<Button
						size="sm"
						variant="primary"
						busy={model.saving.busy}
						disabled={locked || !model.dirty || offline}
						title="Ctrl+S"
						onclick={update}
					>更新</Button>
				{:else}
					<Button
						size="sm"
						variant="primary"
						busy={model.action.busy}
						disabled={locked || !form.title.trim() || offline}
						onclick={publish}
					>发布</Button>
				{/if}
			</div>
		</header>

		<nav class="outline" aria-label="目录">
			<p class="caption">目录</p>
			{#if sections.length}
				<ul {@attach flow} {@attach glide('outline', '::before')}>
					{#each sections as item, index (index)}
						<li>
							<button type="button" class={index === section ? 'on' : undefined} data-depth={item.depth} aria-current={index === section ? 'true' : undefined} onclick={() => body?.locate(item.line)}>{item.text}</button>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="none">加上标题后，这里会列出各节。</p>
			{/if}
			<p class="count"><span class="latin">{stats.words.toLocaleString('zh-CN')}</span> 字<br />约 {stats.readingMinutes} 分钟读完</p>
		</nav>

		<main class="writing">
			<div class="alerts">
				{#if !post}<Feedback task={model.loading} quiet retry={load} />{/if}
				{#if model.status === 'conflict'}<ConflictPanel {model} />{/if}
				{#if model.backups.length}<BackupPanel {model} />{/if}
				{#if model.backupWarning}<Notice tone="warn">{model.backupWarning}</Notice>{/if}
				<!-- 冲突时由冲突面板说明，不再重复报一遍 409。 -->
				{#if model.status !== 'conflict'}
					<Feedback task={model.saving} quiet retry={published ? update : model.save} />
					<Feedback task={model.action} quiet />
				{/if}
			</div>
			<div class="sheet" inert={locked}>
				<Body
					bind:this={body}
					bind:value={form.body}
					bind:mode
					bind:previewing
					bare
					title={form.title}
					placeholder="从这里开始写，输入 / 插入图片、表格、公式……"
					{issues}
					status={synced}
					error={errors.body}
					onsave={commit}
					online={(at) => (line = at)}
				>
					{#snippet header()}
						<div class="title">
							<textarea
								name="title"
								rows="1"
								bind:value={form.title}
								placeholder="标题"
								aria-label="标题"
								maxlength={120}
								aria-invalid={!!errors.title}
								onkeydown={(event) => {
									if (event.key !== 'Enter' || event.isComposing) return;
									event.preventDefault();
									body?.focus();
								}}
							></textarea>
							{#if errors.title}<p class="title-error" transition:fold>{errors.title}</p>{/if}
						</div>
					{/snippet}
				</Body>
			</div>
		</main>

		<aside class="side" class:open={settings} aria-label="文章设置">
			<div class="side-head">
				<h2>文章设置</h2>
				<span class="narrow"><Button size="sm" variant="ghost" icon={X} label="收起文章设置" onclick={() => (settings = false)} /></span>
			</div>
			<div class="fields" inert={locked}>
				<Meta {form} {post} categories={model.categories} {errors} />
			</div>
			<section>
				<h3>发布前检查</h3>
				<CheckPanel
					{issues}
					ready={siteIndex.ready || !!model.check}
					onlocate={(at) => {
						settings = false;
						body?.locate(at);
					}}
				/>
			</section>
			<section>
				<h3>发布</h3>
				<PublishBox {model} {locked} />
				{#if post}<a class="history" href={revisionPath(post.id)}>历史版本</a>{/if}
			</section>
		</aside>
	</div>
{/if}

<style>
	.plain {
		padding: 1.75rem var(--gutter) 4rem;
	}
	.edit {
		--bar-h: 3.875rem;
		--tools-top: var(--bar-h);
		display: grid;
		grid-template: auto minmax(0, 1fr) / 12.5rem minmax(0, 1fr) 19rem;
		min-block-size: 100dvh;
	}
	.bar {
		position: sticky;
		inset-block-start: 0;
		z-index: 5;
		display: flex;
		grid-column: 1 / -1;
		align-items: center;
		gap: 1rem;
		block-size: var(--bar-h);
		padding-inline: 1.25rem;
		background: var(--paper);
	}
	/* 与各页题头同一道双线，进来时画开。 */
	.bar::after {
		content: '';
		position: absolute;
		inset-inline: 0;
		inset-block-end: 0;
		border-block-end: var(--rule-double);
		transform-origin: 0 50%;
		animation: ui-draw var(--t-rise) var(--ease-slide);
	}
	.bar > :global(*) {
		animation: ui-appear var(--t-3) var(--ease-rise);
	}
	.back {
		text-decoration: none;
		white-space: nowrap;
	}
	.brand {
		font-family: var(--f-latin);
		font-size: 1.375rem;
		font-style: italic;
		font-weight: 900;
	}
	.actions {
		display: flex;
		align-items: center;
		gap: 0.625rem;
		margin-inline-start: auto;
	}
	.narrow {
		display: none;
	}

	.outline,
	.side {
		position: sticky;
		inset-block-start: var(--bar-h);
		align-self: start;
		box-sizing: border-box;
		block-size: calc(100dvh - var(--bar-h));
		overflow-y: auto;
		scrollbar-width: thin;
	}
	.outline {
		padding: 1.5rem 1.25rem;
		border-inline-end: 1px solid var(--line);
		font-size: var(--fs--1);
	}
	.caption,
	.none {
		color: var(--ink-soft);
	}
	.outline ul {
		margin: 0.625rem 0 0;
		padding: 0;
		list-style: none;
	}
	.outline button {
		position: relative;
		inline-size: 100%;
		padding: 0.3125rem 0 0.3125rem 0.75rem;
		border: 0;
		border-inline-start: 2px solid transparent;
		color: var(--ink-soft);
		font: inherit;
		line-height: 1.55;
		text-align: start;
		background: none;
		cursor: pointer;
		transition: color var(--t-1) var(--ease-rise);
	}
	.outline [data-depth='3'] {
		padding-inline-start: 1.75rem;
	}
	.outline [data-depth='4'] {
		padding-inline-start: 2.75rem;
	}
	.outline button:hover {
		color: var(--red);
	}
	.outline .on::before {
		content: '';
		position: absolute;
		inset-block: 0;
		inset-inline-start: -2px;
		inline-size: 2px;
		background: var(--red);
	}
	.outline .on {
		color: var(--ink);
		font-family: var(--f-bold);
		font-weight: 700;
	}
	.none {
		margin-block-start: 0.625rem;
		font-size: var(--fs--2);
	}
	.count {
		margin-block-start: 1.5rem;
		padding-block-start: 1rem;
		border-block-start: 1px solid var(--line);
		color: var(--ink-soft);
	}
	.count .latin {
		color: var(--ink);
		font-family: var(--f-latin);
		font-size: 1.375rem;
	}

	.writing {
		display: flex;
		flex-direction: column;
		min-inline-size: 0;
		background: var(--paper-hi);
	}
	.alerts > :global(*) {
		margin: 0.75rem 1rem;
	}
	.sheet {
		--editor-min: calc(100dvh - var(--bar-h));
		--measure: 42.5rem;
		flex: 1;
	}
	.title {
		inline-size: 100%;
		max-inline-size: calc(42.5rem + 2.5rem);
		margin-inline: auto;
		padding: 2.25rem 1.25rem 0;
	}
	.title textarea {
		display: block;
		inline-size: 100%;
		padding: 0;
		border: 0;
		field-sizing: content;
		font-family: var(--f-black);
		font-size: clamp(1.625rem, 1.2rem + 1.6vw, 2.375rem);
		font-weight: 900;
		line-height: 1.4;
		resize: none;
		outline: none;
		background: none;
	}
	.title textarea::placeholder {
		color: var(--ink-faint);
	}
	.title textarea[aria-invalid='true'] {
		animation: ui-nudge var(--t-3) var(--ease-rise);
	}
	.title-error {
		color: var(--red);
		font-size: var(--fs--1);
	}

	.side {
		padding: 1.25rem 1.25rem 2rem;
		border-inline-start: 1px solid var(--ink);
		background: var(--paper-lo);
	}
	.side-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-block-end: 1rem;
	}
	h2 {
		font-size: 1.125rem;
	}
	h3 {
		font-family: var(--f-bold);
		font-size: var(--fs-0);
		font-weight: 700;
	}
	.fields {
		display: grid;
		gap: 1.125rem;
	}
	.side section {
		display: grid;
		gap: 0.625rem;
		margin-block-start: 1.5rem;
		padding-block-start: 0.875rem;
		border-block-start: 2px solid var(--ink);
	}
	.history {
		justify-self: start;
		font-size: var(--fs--1);
	}

	@media (width < 80rem) {
		.edit {
			grid-template-columns: minmax(0, 1fr) 19rem;
		}
		.outline {
			display: none;
		}
	}
	@media (width < 62rem) {
		.edit {
			grid-template-columns: minmax(0, 1fr);
		}
		.narrow {
			display: contents;
		}
		.side {
			position: fixed;
			inset: var(--bar-h) 0 0 auto;
			z-index: 4;
			inline-size: min(22rem, 100vw);
			visibility: hidden;
			translate: 100% 0;
			transition:
				translate var(--t-3) var(--ease-rise),
				visibility var(--t-3);
		}
		.side.open {
			visibility: visible;
			translate: 0 0;
		}
	}
	@media (width < 48rem) {
		.edit {
			--bar-h: 6.5rem;
		}
		.bar {
			flex-wrap: wrap;
			align-content: center;
			gap: 0.375rem 0.75rem;
			padding-inline: 1rem;
		}
		.brand {
			display: none;
		}
		.actions {
			inline-size: 100%;
			gap: 0.375rem;
		}
		.actions > :global(:last-child) {
			margin-inline-start: auto;
		}
		.title {
			padding-block-start: 1.5rem;
		}
	}
</style>
