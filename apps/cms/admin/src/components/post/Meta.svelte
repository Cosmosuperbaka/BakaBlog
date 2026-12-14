<script lang="ts">
import { channelNotes, channelSchema, type Post, type PostForm } from '@bakablog/contract';
import { siteIndex } from '../../lib/site-index.svelte.ts';
import MediaRef from '../MediaRef.svelte';
import OptionalText from '../OptionalText.svelte';
import TagsInput from '../TagsInput.svelte';
import Checkbox from '../ui/Checkbox.svelte';
import Field from '../ui/Field.svelte';
import Input from '../ui/Input.svelte';
import Segmented from '../ui/Segmented.svelte';
import Textarea from '../ui/Textarea.svelte';

/** 编辑页侧栏里的文章资料：除标题与正文外的全部字段，分成几组，字段名与接口的路径一致。 */
let {
	form,
	post,
	errors = {},
}: {
	form: PostForm;
	post: Post | null;
	errors?: Record<string, string>;
} = $props();

const channels = channelSchema.options.map((value) => ({ value, label: channelNotes[value].name }));
const slugHint = $derived(
	post?.previousSlugs.length
		? `曾用 ${post.previousSlugs.join('、')}，旧地址会跳到这里`
		: post
			? '发布后再改，旧地址会自动跳转'
			: '留空时由服务器按标题生成',
);
</script>

<div class="meta">
	<section class="group" aria-label="地址与栏目">
		<Field label="地址" hint={slugHint} error={errors.slug}>
			<Input name="slug" bind:value={form.slug} placeholder="spring-garden" class="mono" />
		</Field>
		<Field label="栏目" hint={channelNotes[form.channel].note} error={errors.channel}>
			<Segmented label="栏目" name="channel" options={channels} bind:value={form.channel} />
		</Field>
		<Field label="摘要" hint="列表与分享卡片上显示，一两句即可" error={errors.summary}>
			{#snippet aside()}{form.summary.length} / 300{/snippet}
			<Textarea name="summary" rows={3} maxlength={300} bind:value={form.summary} />
		</Field>
	</section>

	<section class="group" aria-label="归类">
		<TagsInput bind:value={form.tags} error={errors.tags} suggestions={siteIndex.tags} />
		<Checkbox
			checked={!!form.series}
			onchange={(event) => (form.series = event.currentTarget.checked ? { name: '', order: 1 } : null)}
		>属于一个系列</Checkbox>
		{#if form.series}
			<div class="series">
				<Field label="系列名" error={errors['series.name']}>
					<Input name="series.name" bind:value={form.series.name} />
				</Field>
				<Field label="第几篇" error={errors['series.order']}>
					<Input name="series.order" type="number" min="1" bind:value={form.series.order} />
				</Field>
			</div>
		{/if}
	</section>

	<section class="group" aria-label="封面">
		<MediaRef bind:value={form.cover} {errors} />
	</section>

	<section class="group" aria-label="其他">
		<Checkbox name="pinned" bind:checked={form.pinned} hint="排在列表最前面">置顶</Checkbox>
		<Checkbox name="commentsEnabled" bind:checked={form.commentsEnabled} hint="关掉后已有留言仍然显示">开放留言</Checkbox>
		<OptionalText
			name="canonicalUrl"
			label="规范链接"
			hint="首发在别处时填原文地址"
			placeholder="https://example.com/…"
			bind:value={form.canonicalUrl}
			error={errors.canonicalUrl}
		/>
	</section>
</div>

<style>
	.meta {
		display: grid;
	}
	.group {
		display: grid;
		gap: var(--s-4);
		padding: var(--s-4) var(--s-4) var(--s-5);
	}
	.group + .group {
		border-block-start: 1px solid var(--line);
	}
	.series {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 5.5rem;
		gap: var(--s-3);
		padding-inline-start: var(--s-3);
		border-inline-start: 2px solid var(--gold-line);
	}
	.meta :global(.mono input) {
		font-family: var(--f-mono);
		font-size: 0.875rem;
	}
</style>
