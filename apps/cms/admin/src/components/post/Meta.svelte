<script lang="ts">
import { limits } from '@bakablog/contract';
import type { postEditor } from '../../lib/post-editor.svelte.ts';
import { siteIndex } from '../../lib/site-index.svelte.ts';
import MediaRef from '../MediaRef.svelte';
import OptionalText from '../OptionalText.svelte';
import TagsInput from '../TagsInput.svelte';
import Checkbox from '../ui/Checkbox.svelte';
import Field from '../ui/Field.svelte';
import Input from '../ui/Input.svelte';
import Select from '../ui/Select.svelte';
import Textarea from '../ui/Textarea.svelte';
import FormerSlugs from './FormerSlugs.svelte';

/** 右栏的文章设置：除标题与正文外的全部字段，字段名与接口的路径一致。 */
let {
	model,
	errors = {},
	explain,
}: {
	model: ReturnType<typeof postEditor>;
	errors?: Record<string, string>;
	/** 没成的时候带到说明那里。 */
	explain: () => void;
} = $props();

const form = $derived(model.form);
const post = $derived(model.post);
// 分类在别处被改名时，文章原来的分类仍要显示得出来。
const options = $derived(
	[...new Set([...model.categories, ...(form.category ? [form.category] : [])])].map((value) => ({
		value,
		label: value,
	})),
);
</script>

<Field label="分类" error={errors.category}>
	<Select name="category" {options} bind:value={form.category} />
</Field>
<TagsInput bind:value={form.tags} error={errors.tags} suggestions={siteIndex.tags} />
<Field label="地址" hint={post ? '发布后再改，旧地址会自动跳转' : '留空时按标题生成'} error={errors.slug}>
	<Input name="slug" bind:value={form.slug} placeholder="hello-world" class="slug" />
</Field>
<FormerSlugs {model} {explain} />
<Field label="摘要" error={errors.summary}>
	{#snippet aside()}{form.summary.length} / {limits.summary}{/snippet}
	<Textarea name="summary" rows={3} maxlength={limits.summary} placeholder="列表与分享卡片上显示，一两句即可" bind:value={form.summary} />
</Field>
<MediaRef bind:value={form.cover} {errors} />
<OptionalText
	name="canonicalUrl"
	label="规范链接"
	hint="首发在别处时填原文地址"
	placeholder="https://example.com/…"
	bind:value={form.canonicalUrl}
	error={errors.canonicalUrl}
/>
<Checkbox name="commentsEnabled" bind:checked={form.commentsEnabled} hint="关掉后已有留言仍然显示">开放留言</Checkbox>

<style>
	:global(.slug input) {
		font-family: var(--f-mono);
		font-size: 0.875rem;
	}
</style>
