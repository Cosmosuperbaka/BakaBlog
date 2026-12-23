<script lang="ts">
import { limits, unpublishable } from '@bakablog/contract';
import { onMount, untrack } from 'svelte';
import { MediaQuery } from 'svelte/reactivity';
import Body from '../components/Body.svelte';
import Feedback from '../components/Feedback.svelte';
import { isSaveKey } from '../components/keys.ts';
import { bringIntoView, locateField } from '../components/locate.ts';
import BackupPanel from '../components/post/BackupPanel.svelte';
import CheckPanel from '../components/post/CheckPanel.svelte';
import ConflictPanel from '../components/post/ConflictPanel.svelte';
import Meta from '../components/post/Meta.svelte';
import PublishBox from '../components/post/PublishBox.svelte';
import Revisions from '../components/post/Revisions.svelte';
import SaveStatus from '../components/post/SaveStatus.svelte';
import SidePanel from '../components/post/SidePanel.svelte';
import { statusBadge, statusLabel } from '../components/status.ts';
import Badge from '../components/ui/Badge.svelte';
import Button from '../components/ui/Button.svelte';
import EmptyState from '../components/ui/EmptyState.svelte';
import { flow, fold, glide } from '../components/ui/motion.ts';
import Notice from '../components/ui/Notice.svelte';
import { ask, toast } from '../components/ui/overlays.svelte.ts';
import Segmented from '../components/ui/Segmented.svelte';
import Skeleton from '../components/ui/Skeleton.svelte';
import { currentSection } from '../editor/outline.ts';
import type { EditorMode } from '../editor/types.ts';
import { revisionPath } from '../lib/admin.svelte.ts';
import { admin } from '../lib/app.ts';
import { Review } from '../lib/review.svelte.ts';
import { siteIndex } from '../lib/site-index.svelte.ts';

const { model, load, close } = admin.openEditor();
model.watch();
onMount(() => {
	void load();
	return close;
});
/** 新写一篇，标题框一出现就能写。编辑器载入期间站主已经点进别处的，不抢焦点。 */
let fresh = !admin.route.id;
let title: HTMLTextAreaElement | undefined;
function begin(node: HTMLTextAreaElement) {
	title = node;
	if (fresh && document.activeElement === document.body) title.focus();
	fresh = false;
}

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

/* ── 窄屏上文章设置收成抽屉。里面有栏目填错时只在按钮上记一笔，不自己弹出来挡住正文 ── */
let settings = $state(false);
const phone = new MediaQuery('width < 48rem');
const misfiled = $derived(Object.keys(errors).some((key) => key !== 'title' && key !== 'body'));

/* ── 自己按下的保存、更新、发布没成：带到第一处要改的；没指明哪一栏的，去看正文上方的说明 ── */
let notes = $state<HTMLElement>();
function explain() {
	if (locateField(...Object.keys(errors))) return;
	settings = false;
	if (notes?.childElementCount) bringIntoView(notes, 'start');
}
// 冲突与备份停用了正文和设置，要做的选择在正文上方，抽屉先让开；选完接着写。
let held = false;
$effect(() => {
	if (locked) settings = false;
	else if (held) untrack(carryOn);
	held = locked;
});
function carryOn() {
	const at = document.activeElement;
	if (at !== document.body && !notes?.contains(at)) return;
	if (form.title.trim()) body?.focus();
	else title?.focus();
}

/* ── 目录、字数与发布前检查；服务器复核过就以复核结果为准 ── */
const review = new Review(() => ({
	body: form.body,
	post: { summary: form.summary, tags: [...form.tags], cover: form.cover && { ...form.cover } },
	context: siteIndex.ready
		? {
				mediaPaths: siteIndex.mediaPaths,
				postSlugs: new Set([...siteIndex.postSlugs, form.slug]),
			}
		: undefined,
}));
const section = $derived(currentSection(review.sections, line));
const issues = $derived(model.check ? model.check.issues : review.issues);
const blocking = $derived(issues.filter((issue) => issue.level === 'error').length);

/** 保存快捷键：草稿立即保存，已发布文章就是「更新」。 */
async function commit() {
	if (locked) return;
	if (published) await update();
	else if (!(await model.save())) explain();
}
async function update() {
	if (!model.dirty) return;
	if (await model.updatePublished()) toast('已更新，部署后读者就能看到');
	else explain();
}
function goto(at: number) {
	settings = false;
	body?.locate(at);
}
/** 发布与定时之前：服务器不会收的，带到那一处去改；其余的由作者决定要不要先改。 */
async function clear(action: '发布' | '定时') {
	const stop = issues.find(({ code }) => unpublishable.has(code));
	if (!stop)
		return (
			!blocking ||
			ask({
				title: `还有问题没改，仍然${action}？`,
				message: `发布前检查发现 ${blocking} 处要改的地方。`,
				confirm: `仍然${action}`,
				danger: true,
			})
		);
	const line = stop.line ?? 1;
	const fix = await ask({
		title: `现在还不能${action}`,
		message: stop.line === null ? stop.message : `第 ${line} 行：${stop.message}`,
		confirm: '去改',
	});
	if (fix) goto(line);
	return false;
}
async function publish() {
	if (!(await clear('发布'))) return;
	if (await model.publish()) toast('已发布，部署后读者就能看到');
	else explain();
}

function onkeydown(event: KeyboardEvent) {
	if (isSaveKey(event)) void commit();
}
</script>

<svelte:window
	{onkeydown}
	ononline={() => {
		offline = false;
		void model.resume();
	}}
	onoffline={() => (offline = true)}
/>

{#if revisions}
	<div class="plain"><Revisions {model} /></div>
{:else if admin.route.id && !post}
	<div class="plain">
		{#if model.loading.error}
			<Feedback task={model.loading} retry={load} />
			<EmptyState title="打不开这篇文章" description="它可能已经移进回收站，或者地址写错了。">
				{#snippet actions()}<Button href={admin.list.path} data-top={admin.list.top}>回到文章列表</Button>{/snippet}
			</EmptyState>
		{:else}
			<Skeleton block="24rem" label="正在打开文章" />
		{/if}
	</div>
{:else}
	<div class="edit enter">
		<header class="bar" data-own-motion>
			<a class="back" href={admin.list.path} data-top={admin.list.top}>← 文章</a>
			<span class="brand" aria-hidden="true">BakaBlog</span>
			<Badge tone={badge.tone} solid={badge.solid}>{statusLabel[post?.status ?? 'draft']}</Badge>
			<SaveStatus status={model.status} saved={post?.updatedAt} {offline} created={!!post} {explain} />
			<div class="actions">
				<Segmented size="sm" label="编辑方式" options={modes} bind:value={mode} />
				<Button size="sm" onclick={() => (previewing = true)}>预览</Button>
				<span class="narrow"><Button size="sm" aria-expanded={settings} aria-controls="post-settings" onclick={() => (settings = !settings)}>设置{#if misfiled}<span class="misfiled">有要改的</span>{/if}</Button></span>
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
			{#if review.sections.length}
				<ul {@attach flow} {@attach glide('outline', '::before')}>
					{#each review.sections as item, index (index)}
						<li>
							<button type="button" class={index === section ? 'on' : undefined} data-depth={item.depth} aria-current={index === section ? 'true' : undefined} onclick={() => body?.locate(item.line)}>{item.text}</button>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="none">加上标题后，这里会列出各节。</p>
			{/if}
			<p class="count"><span class="latin">{review.stats.words.toLocaleString('zh-CN')}</span> 字<br />约 {review.stats.readingMinutes} 分钟读完</p>
		</nav>

		<main class="writing" inert={settings && phone.current && !locked}>
			<div class="alerts" bind:this={notes}>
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
					error={errors.body}
					online={(at) => (line = at)}
				>
					{#snippet header()}
						<div class="title">
							<textarea
								{@attach begin}
								name="title"
								rows="1"
								bind:value={form.title}
								placeholder="标题"
								aria-label="标题"
								maxlength={limits.title}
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

		<SidePanel id="post-settings" title="文章设置" bind:open={settings}>
			<div class="fields" inert={locked}>
				<Meta {form} {post} categories={model.categories} {errors} />
			</div>
			<section>
				<h3>发布前检查</h3>
				<CheckPanel
					{issues}
					ready={siteIndex.ready || !!model.check}
					error={model.check ? '' : review.error}
					onlocate={goto}
				/>
			</section>
			<section>
				<h3>发布</h3>
				<PublishBox {model} {locked} clear={() => clear('定时')} {explain} />
				{#if post}<a class="history" href={revisionPath(post.id)}>历史版本</a>{/if}
			</section>
		</SidePanel>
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
	/* 地方不够时先收保存状态那句话，别的都不让。 */
	.bar > :global(:not(.status)) {
		flex: none;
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
	.misfiled {
		margin-inline-start: 0.5em;
		color: var(--red);
		font-family: var(--f-serif);
		font-weight: 400;
		font-size: var(--fs--2);
	}

	.outline {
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
	.alerts {
		scroll-margin-block-start: var(--bar-h);
	}
	.alerts > :global(*) {
		margin: 0.75rem 1rem;
		scroll-margin-block-start: calc(var(--bar-h) + 0.75rem);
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

	h3 {
		font-family: var(--f-bold);
		font-size: var(--fs-0);
		font-weight: 700;
	}
	.fields {
		display: grid;
		gap: 1.125rem;
	}
	section {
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
		.brand {
			display: none;
		}
		.narrow {
			display: contents;
		}
	}
	@media (width < 48rem) {
		.edit {
			--bar-h: 6.5rem;
		}
		.bar {
			display: grid;
			grid-template-columns: auto auto minmax(0, 1fr);
			align-content: center;
			justify-items: start;
			gap: 0.375rem 0.75rem;
			padding-inline: 1rem;
		}
		.bar > :global(.status) {
			max-inline-size: 100%;
		}
		.actions {
			grid-column: 1 / -1;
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
