<script lang="ts">
import { licenseSchema, siteSettingsSchema } from '@bakablog/contract';
import { onMount } from 'svelte';
import Feedback from '../components/Feedback.svelte';
import MediaRef from '../components/MediaRef.svelte';
import { api } from '../lib/app.ts';
import { siteSettings } from '../lib/settings.svelte.ts';

const model = siteSettings(api);
const { site } = model;
const form = $derived(site.form);
onMount(() => {
	void site.load();
});
</script>

<Feedback task={site.task} />
{#if form}
	<fieldset disabled={site.task.busy}>
		<label>标题<input name="title" bind:value={form.title} /></label>
		<label>副标题<input name="subtitle" bind:value={form.subtitle} /></label>
		<label>描述<textarea name="description" bind:value={form.description}></textarea></label>
		<label>时区<input name="timezone" bind:value={form.timezone} /></label>
		<label><input type="checkbox" name="commentsEnabled" bind:checked={form.commentsEnabled} />允许留言</label>
		<label><input type="checkbox" name="guestbookEnabled" bind:checked={form.guestbookEnabled} />开放留言板</label>
		<label>作者<input name="author.name" bind:value={form.author.name} /></label>
		<label>简介<input name="author.bio" bind:value={form.author.bio} /></label>
		<MediaRef name="author.avatar" label="头像" bind:value={form.author.avatar} />
		{#each form.author.links as link, index}
			<label>名称<input name={`author.links.${index}.label`} bind:value={link.label} /></label>
			<label>网址<input name={`author.links.${index}.url`} bind:value={link.url} /></label>
			<button onclick={() => model.removeLink(index)}>移除链接</button>
		{/each}
		<button name="author.links" onclick={model.addLink}>添加链接</button>
		<label>备案号<input name="footer.icp" bind:value={form.footer.icp} /></label>
		<label>公安备案<input name="footer.police" bind:value={form.footer.police} /></label>
		<label>建站年份<input type="number" name="footer.since" bind:value={() => form?.footer.since, (year) => { if (form) form.footer.since = year ?? null; }} /></label>
		<label>附言<input name="footer.note" bind:value={form.footer.note} /></label>
		<label>授权<select name="license" bind:value={form.license}>
			{#each licenseSchema.options as license}<option>{license}</option>{/each}
		</select></label>
		<label><input type="checkbox" checked={!!form.analytics} onchange={(event) => model.analytics(event.currentTarget.checked)} />访问统计</label>
		{#if form.analytics}
			<label>服务<select name="analytics.provider" bind:value={form.analytics.provider}>
				{#each siteSettingsSchema.shape.analytics.unwrap().shape.provider.options as provider}<option>{provider}</option>{/each}
			</select></label>
			<label>脚本地址<input name="analytics.scriptUrl" bind:value={form.analytics.scriptUrl} /></label>
			<label>站点 ID<input name="analytics.siteId" bind:value={form.analytics.siteId} /></label>
		{/if}
		{#each siteSettingsSchema.shape.verification.keyof().options as key}
			<label>{key} 验证码<input name={`verification.${key}`} bind:value={form.verification[key]} /></label>
		{/each}
		<button onclick={site.save}>保存</button>
	</fieldset>
	{#if site.saved}<p>已保存</p>{/if}
{:else if site.task.error}<button onclick={site.load}>重试</button>{/if}
