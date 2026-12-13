<script lang="ts">
import type { LintIssue } from '@bakablog/contract';
import { lintPost } from '@bakablog/markdown/lint';
import History from '@lucide/svelte/icons/history';
import ListChecks from '@lucide/svelte/icons/list-checks';
import PanelRightClose from '@lucide/svelte/icons/panel-right-close';
import PanelRightOpen from '@lucide/svelte/icons/panel-right-open';
import Upload from '@lucide/svelte/icons/upload';
import { onMount } from 'svelte';
import Body from '../components/Body.svelte';
import Feedback from '../components/Feedback.svelte';
import BackupPanel from '../components/post/BackupPanel.svelte';
import CheckPanel from '../components/post/CheckPanel.svelte';
import ConflictPanel from '../components/post/ConflictPanel.svelte';
import Meta from '../components/post/Meta.svelte';
import PublishBox from '../components/post/PublishBox.svelte';
import Revisions from '../components/post/Revisions.svelte';
import SaveStatus from '../components/post/SaveStatus.svelte';
import { siteIndex } from '../components/post/site-index.svelte.ts';
import Button from '../components/ui/Button.svelte';
import EmptyState from '../components/ui/EmptyState.svelte';
import Notice from '../components/ui/Notice.svelte';
import { ask, toast } from '../components/ui/overlays.svelte.ts';
import SealButton from '../components/ui/SealButton.svelte';
import Skeleton from '../components/ui/Skeleton.svelte';
import { paths, revisionPath } from '../lib/admin.svelte.ts';
import { admin } from '../lib/app.ts';

const { model, load, close } = admin.openEditor();
model.watch();
onMount(() => {
	void load();
	return close;
});

const form = $derived(model.form);
const post = $derived(model.post);
const revisions = admin.route.page === 'revisions';
/** 冲突与本地备份要先处理，处理前不让写。 */
const locked = $derived(model.status === 'conflict' || model.backups.length > 0);
const errors = $derived({ ...model.saving.fields, ...model.action.fields });
const published = $derived(post?.status === 'published');

let offline = $state(typeof navigator !== 'undefined' && !navigator.onLine);
let body = $state<Body>();
let stamped = $state(false);

/* ── 侧栏开合：记在本机，下次打开照旧 ── */
const asideKey = 'bakablog:admin:post-aside';
let aside = $state(localStorage.getItem(asideKey) !== 'closed');
$effect(() => {
	localStorage.setItem(asideKey, aside ? 'open' : 'closed');
});

/* ── 边写边查：停笔一会儿在本地跑一遍发布前检查；服务器复核过就以复核结果为准 ── */
let live = $state.raw<LintIssue[]>([]);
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
const issues = $derived(model.check ? model.check.issues : live);
const blocking = $derived(issues.filter((issue) => issue.level === 'error').length);

const saveState = $derived.by(() => {
	if (!post) return undefined;
	switch (model.status) {
		case 'saving':
			return 'saving';
		case 'failed':
		case 'conflict':
			return 'error';
		case 'idle':
			return 'saved';
		default:
			return 'dirty';
	}
});

/** 保存快捷键：草稿立即保存，已发布文章就是「更新已发布文章」。 */
function commit() {
	if (locked) return;
	if (published) void update();
	else void model.save();
}

async function update() {
	if (await model.updatePublished()) toast('已更新，部署后读者就能看到');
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
	stamped = false;
	if (await model.publish()) {
		stamped = true;
		toast('已发布，部署后读者就能看到');
	}
}

let checking = $state(false);
async function inspect() {
	aside = true;
	checking = true;
	await model.inspect();
	checking = false;
}

function onkeydown(event: KeyboardEvent) {
	if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 's') {
		// 编辑区里的保存键由编辑器自己接，这里管侧栏与标题。
		if (event.defaultPrevented) return;
		event.preventDefault();
		commit();
	}
}
</script>

<svelte:window {onkeydown} ononline={() => (offline = false)} onoffline={() => (offline = true)} />

{#if revisions}
	<Revisions {model} />
{:else if admin.route.id && !post}
	{#if model.loading.error}
		<Feedback task={model.loading} retry={load} />
		<EmptyState title="打不开这篇文章" description="它可能已经移进回收站，或者地址写错了。">
			{#snippet actions()}<Button href={paths.posts}>回到文章列表</Button>{/snippet}
		</EmptyState>
	{:else}
		<Skeleton block="24rem" label="正在打开文章" />
	{/if}
{:else}
	<div class="edit" class:aside-open={aside}>
		<header class="bar">
			<SaveStatus status={model.status} saved={post?.updatedAt} {offline} created={!!post} />
			<div class="tools">
				{#if post}
					<Button variant="ghost" size="sm" icon={History} href={revisionPath(post.id)}>历史版本</Button>
				{/if}
				<Button
					variant="ghost"
					size="sm"
					icon={ListChecks}
					busy={checking}
					disabled={locked || !post || (published && model.dirty) || model.action.busy}
					onclick={inspect}
				>发布前检查</Button>
				<Button
					variant="ghost"
					size="sm"
					icon={aside ? PanelRightClose : PanelRightOpen}
					label={aside ? '收起资料栏' : '展开资料栏'}
					onclick={() => (aside = !aside)}
				/>
				<span class="sep" aria-hidden="true"></span>
				{#if published}
					<Button
						variant="primary"
						icon={Upload}
						busy={model.saving.busy}
						disabled={locked || !model.dirty || offline}
						title="Ctrl+S"
						onclick={update}
					>更新已发布文章</Button>
				{:else}
					<SealButton
						busy={model.action.busy}
						disabled={locked || !form.title.trim() || offline}
						{stamped}
						onclick={publish}
					>发布</SealButton>
				{/if}
			</div>
		</header>

		<div class="alerts">
			{#if model.status === 'conflict'}<ConflictPanel {model} />{/if}
			{#if model.backups.length}<BackupPanel {model} />{/if}
			{#if model.backupWarning}<Notice tone="warn">{model.backupWarning}</Notice>{/if}
			{#if published && model.dirty && !locked}
				<Notice tone="info">这些修改只存在本机。按「更新已发布文章」（Ctrl+S）之后，读者才会在下次部署后看到。</Notice>
			{/if}
			<!-- 冲突时由冲突面板说明，不再重复报一遍 409。 -->
			{#if model.status !== 'conflict'}
				<Feedback task={model.saving} quiet retry={published ? update : model.save} />
				<Feedback task={model.action} quiet />
			{/if}
		</div>

		<div class="work">
			<div class="writing" inert={locked}>
				<label class="title">
					<span class="sr-only">标题</span>
					<input name="title" bind:value={form.title} placeholder="标题" maxlength={120} aria-invalid={!!errors.title} autocomplete="off" />
				</label>
				{#if errors.title}<p class="title-error">{errors.title}</p>{/if}
				<Body
					bind:this={body}
					bind:value={form.body}
					hideLabel
					channel={form.channel}
					placeholder="从这里开始写。输入 / 插入图片、表格、公式……"
					{issues}
					{saveState}
					onsave={commit}
				/>
			</div>
			{#if aside}
				<aside class="side" aria-label="文章资料" inert={locked}>
					<section class="block">
						<h2>发布</h2>
						<PublishBox {model} {locked} />
					</section>
					<section class="block">
						<h2>检查{#if model.check}<span class="tag">已复核</span>{/if}</h2>
						<CheckPanel {issues} stats={model.check?.stats} onlocate={(line) => body?.locate(line)} />
					</section>
					<section class="block flush">
						<h2>资料</h2>
						<Meta {form} {post} {errors} />
					</section>
				</aside>
			{/if}
		</div>
	</div>
{/if}

<style>
	.edit {
		display: grid;
		gap: var(--s-3);
	}
	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--s-2) var(--s-4);
		margin-block-start: calc(-1 * var(--s-3));
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--s-1);
	}
	.sep {
		inline-size: 1px;
		block-size: 1.5rem;
		margin-inline: var(--s-2);
		background: var(--gold-line);
	}
	.alerts:empty {
		display: none;
	}
	.alerts {
		display: grid;
		gap: var(--s-3);
	}
	.work {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--s-5);
		align-items: start;
	}
	.aside-open .work {
		grid-template-columns: minmax(0, 1fr) 19.5rem;
	}
	.writing {
		display: grid;
		gap: var(--s-3);
		min-inline-size: 0;
		--body-h: max(32rem, calc(100dvh - 15rem));
	}
	.title input {
		inline-size: 100%;
		padding: 0.15em 0 0.3em;
		border: 0;
		border-block-end: 1px solid var(--gold-line);
		background: none;
		color: var(--ink);
		font-family: var(--f-display);
		font-weight: var(--w-display);
		font-size: var(--fs-4);
		line-height: 1.35;
		letter-spacing: 0.03em;
		outline: none;
		transition: border-color var(--t-2) var(--ease-out);
	}
	.title input::placeholder {
		color: var(--ink-faint);
	}
	.title input:focus-visible {
		border-block-end-color: var(--focus);
		box-shadow: 0 1px 0 0 var(--focus);
	}
	.title input[aria-invalid='true'] {
		border-block-end-color: var(--cinnabar);
	}
	.title-error {
		margin-block-start: calc(-1 * var(--s-2));
		color: var(--cinnabar);
		font-size: var(--fs--1);
	}
	.side {
		position: sticky;
		inset-block-start: var(--s-4);
		display: grid;
		max-block-size: calc(100dvh - 2 * var(--s-4));
		overflow-y: auto;
		overscroll-behavior: contain;
		border: 1px solid var(--line);
		border-radius: var(--r-sheet);
		background: var(--paper);
		box-shadow: var(--shadow-sheet);
		scrollbar-width: thin;
		animation: side-in var(--t-2) var(--ease-out);
	}
	.block {
		display: grid;
		gap: var(--s-3);
		padding: var(--s-4);
	}
	.block + .block {
		border-block-start: 1px solid var(--gold-line);
	}
	.block.flush {
		gap: 0;
		padding-inline: 0;
		padding-block-end: 0;
	}
	.block.flush h2 {
		padding-inline: var(--s-4);
	}
	h2 {
		display: flex;
		align-items: center;
		gap: var(--s-2);
		color: var(--ink-soft);
		font-size: var(--fs--1);
		font-weight: var(--w-serif);
		letter-spacing: 0.3em;
	}
	.tag {
		color: var(--malachite);
		font-size: var(--fs--2);
		letter-spacing: 0.08em;
	}
	.sr-only {
		position: absolute;
		inline-size: 1px;
		block-size: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	@keyframes side-in {
		from {
			opacity: 0;
			transform: translateX(8px);
		}
	}
	@media (width < 80rem) {
		.aside-open .work {
			grid-template-columns: minmax(0, 1fr) 17rem;
		}
	}
	@media (width < 60rem) {
		.aside-open .work {
			grid-template-columns: minmax(0, 1fr);
		}
		.side {
			position: static;
			max-block-size: none;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.side {
			animation: none;
		}
	}
</style>
