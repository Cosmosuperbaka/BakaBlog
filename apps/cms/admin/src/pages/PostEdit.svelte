<script lang="ts">
import { channelNotes, channelSchema, type PostForm } from '@bakablog/contract';
import { onMount } from 'svelte';
import Body from '../components/Body.svelte';
import Feedback from '../components/Feedback.svelte';
import MediaRef from '../components/MediaRef.svelte';
import OptionalText from '../components/OptionalText.svelte';
import TagsInput from '../components/TagsInput.svelte';
import { editPath, revisionPath } from '../lib/admin.svelte.ts';
import { admin } from '../lib/app.ts';

const { model, load, close } = admin.openEditor();
const fieldNames = {
	commentsEnabled: '开放留言',
	slug: '地址',
	title: '标题',
	summary: '摘要',
	channel: '栏目',
	tags: '标签',
	series: '系列',
	cover: '封面',
	body: '正文',
	pinned: '置顶',
	canonicalUrl: '规范链接',
} satisfies Record<keyof PostForm, string>;
const labels = (fields: (keyof PostForm)[]) =>
	fields.map((key) => fieldNames[key]).join('、') || '无';
const form = $derived(model.form);
let body = $state<Body>();
model.watch();
onMount(() => {
	void load();
	return close;
});
</script>

<Feedback task={model.loading} />
<Feedback task={model.saving} />
<Feedback task={model.action} />
{#if model.backupWarning}<p role="alert">{model.backupWarning}</p>{/if}
{#if model.remote}
	<h2>其他位置修改了文章</h2>
	<pre>{JSON.stringify(model.remote, null, 2)}</pre>
	{#if model.conflictFields}
		{#if model.conflictFields.local.length}<p>我修改了 {labels(model.conflictFields.local)}。</p>{/if}
		{#if model.conflictFields.remote.length}<p>对方修改了 {labels(model.conflictFields.remote)}。</p>{/if}
		{#if model.conflictFields.overwritten.length}
			<p>用我的覆盖会回退对方修改的 {labels(model.conflictFields.overwritten)}。</p>
		{/if}
	{/if}
	<button onclick={() => model.resolve(false)}>载入对方的版本</button>
	{#if model.canRetry}
		<button onclick={() => model.resolve(true)}>在最新版本上重试操作</button>
	{:else if model.dirty}
		<button onclick={() => model.resolve(true)}>{model.conflictFields?.overwritten.length ? '用我的覆盖' : '合并我的修改'}</button>
	{/if}
{:else if model.status === 'conflict'}
	<button disabled={model.loading.busy} onclick={model.loadRemote}>重新读取对方的版本</button>
{:else if model.backups.length}
	<p role="status">这篇文章有以下本地备份。</p>
	{#each model.backups as backup (backup.key)}
		<p>序号 {backup.version}，保存于 {new Date(backup.savedAt).toLocaleString()}，修改了 {labels(backup.fields.local)}。</p>
		{#if backup.fields.overwritten.length}
			<p>恢复会覆盖对方修改的 {labels(backup.fields.overwritten)}。</p>
		{/if}
		<button onclick={() => model.recoverBackup(backup.key)}>在最新版本上恢复这份修改</button>
		<button onclick={() => model.discardBackup(backup.key)}>丢弃这份备份</button>
	{/each}
	<button onclick={model.skipBackups}>保留备份，继续编辑当前版本</button>
{/if}
{#if admin.route.page === 'revisions'}
	<h1>修订记录</h1>
	<Feedback task={model.history} />
	{#if model.restoredId}<p role="status">已恢复版本 {model.restoredId}</p>{/if}
	{#if model.post}
		<a href={editPath(model.post.id)}>返回文章</a>
		{#each model.revisions as item}
			<p><a href={revisionPath(item.postId, item.id)}>{item.title}</a> {item.createdAt} {item.author} {item.words} 字</p>
		{/each}
		{#if model.revision}
			{@const revision = model.revision}
			<h2>{revision.title}</h2><pre>{revision.body}</pre>
			<button disabled={model.action.busy || model.status === 'conflict' || !!model.backups.length || model.dirty} onclick={() => confirm('恢复该版本的标题和正文？') && model.restore(revision.id)}>恢复版本</button>
		{/if}
	{/if}
{:else if !admin.route.id || model.post}
	<h1>编辑文章</h1>
	<p role="status">保存状态：{model.status === 'unpublished' ? '有未发布的修改' : model.status}</p>
	{#if model.post}
		{@const post = model.post}
		<p>{post.status} {post.scheduledAt ?? ''} {post.scheduledBy ?? ''} 首发：{post.publishedAt ?? '无'} 曾用地址：{post.previousSlugs.join('、')}</p>
		{#if post.status === 'published'}<p>修改仅在本地备份，点击「更新已发布文章」后才会公开。</p>{/if}
		<a href={revisionPath(post.id)}>修订记录</a>
	{/if}
	<fieldset disabled={model.action.busy || !!model.backups.length || model.status === 'conflict'}>
		<label>标题<input name="title" bind:value={form.title} /></label>
		<label>地址<input name="slug" bind:value={form.slug} /></label>
		<label>栏目<select name="channel" bind:value={form.channel}>
			{#each channelSchema.options as key}<option value={key}>{channelNotes[key].name}</option>{/each}
		</select></label>
		<label>摘要<textarea name="summary" bind:value={form.summary}></textarea></label>
		<TagsInput bind:value={form.tags} />
		<label><input type="checkbox" checked={!!form.series} onchange={(event) => form.series = event.currentTarget.checked ? { name: '', order: 1 } : null} />系列</label>
		{#if form.series}
			<label>名称<input name="series.name" bind:value={form.series.name} /></label>
			<label>顺序<input type="number" name="series.order" bind:value={form.series.order} /></label>
		{/if}
		<MediaRef bind:value={form.cover} />
		<OptionalText name="canonicalUrl" label="规范链接" bind:value={form.canonicalUrl} />
		<label><input type="checkbox" name="pinned" bind:checked={form.pinned} />置顶</label>
		<label><input type="checkbox" name="commentsEnabled" bind:checked={form.commentsEnabled} />开放留言</label>
		<Body bind:this={body} bind:value={form.body} />
		{#if model.post?.status === 'published'}
			<button disabled={model.saving.busy || !model.dirty} onclick={model.updatePublished}>更新已发布文章</button>
		{:else}
			<button disabled={model.saving.busy} onclick={model.save}>保存</button>
			<button onclick={model.publish}>发布</button>
		{/if}
		<button disabled={model.post?.status === 'published' && model.dirty} onclick={model.inspect}>发布前检查</button>
		{#if model.post && model.post.status !== 'draft'}<button disabled={model.post.status === 'published' && model.dirty} onclick={model.unpublish}>撤回或取消定时</button>{/if}
		{#if model.post?.status !== 'published'}
			<label>本地时间<input name="at" type="datetime-local" bind:value={model.at} /></label>
			<button onclick={model.schedule}>定时发布</button>
		{/if}
	</fieldset>
	{#if model.check}
		<p>{model.check.stats.words} 字，{model.check.stats.images} 张图，约 {model.check.stats.readingMinutes} 分钟</p>
		{#each model.issues as issue}
			<p>{issue.level} {issue.code}
				{#if issue.line}<button onclick={() => issue.line && body?.locate(issue.line)}>{issue.label}</button>{:else}{issue.label}{/if}
			</p>
		{/each}
	{/if}
{/if}
