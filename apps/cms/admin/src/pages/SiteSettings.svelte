<script lang="ts">
import { limits, siteSettingsSchema } from '@bakablog/contract';
import Plus from '@lucide/svelte/icons/plus';
import X from '@lucide/svelte/icons/x';
import { onMount } from 'svelte';
import CategoryList from '../components/CategoryList.svelte';
import Feedback from '../components/Feedback.svelte';
import MediaRef from '../components/MediaRef.svelte';
import { trackDirty } from '../components/system/dirty.svelte.ts';
import SaveBar from '../components/system/SaveBar.svelte';
import { licenseOptions, providerOptions, verificationLabels } from '../components/system/site.ts';
import Button from '../components/ui/Button.svelte';
import Checkbox from '../components/ui/Checkbox.svelte';
import Field from '../components/ui/Field.svelte';
import FormSection from '../components/ui/FormSection.svelte';
import Input from '../components/ui/Input.svelte';
import { flow, fold, leave } from '../components/ui/motion.ts';
import Select from '../components/ui/Select.svelte';
import Skeleton from '../components/ui/Skeleton.svelte';
import Textarea from '../components/ui/Textarea.svelte';
import { admin, api } from '../lib/app.ts';
import { rowKeys } from '../lib/row-keys.ts';
import { siteSettings } from '../lib/settings.svelte.ts';

const model = siteSettings(api);
const { site } = model;
const form = $derived(site.form);
const errors = $derived(site.saving.fields);
const tracker = trackDirty(() => site.form);
const linkKeys = rowKeys();
const verificationKeys = siteSettingsSchema.shape.verification.keyof().options;

onMount(() => {
	void site.load();
});
function removeLink(index: number) {
	linkKeys.remove(index);
	model.removeLink(index);
}
async function save() {
	if (await site.save()) void admin.summary.load();
}
</script>

<div class="page enter">
	<Feedback task={site.loading} quiet retry={site.load} />

	{#if form}
		<FormSection title="站点" description="前台的名字与介绍，也是分享卡片上的文案。" columns={2} disabled={site.saving.busy}>
			<Field label="标题" required error={errors.title}><Input name="title" bind:value={form.title} /></Field>
			<Field label="副标题" error={errors.subtitle}><Input name="subtitle" bind:value={form.subtitle} /></Field>
			<div class="wide">
				<Field label="描述" hint={`首页的 meta description，最多 ${limits.siteDescription} 字。`} error={errors.description}>
					<Textarea name="description" rows={2} bind:value={form.description} />
				</Field>
			</div>
			<Field label="时区" hint="前台显示日期所用，写 IANA 名称，如 Asia/Shanghai。" error={errors.timezone}>
				<Input name="timezone" bind:value={form.timezone} />
			</Field>
			<Field label="授权方式" hint="文章默认的版权声明。" error={errors.license}>
				<Select name="license" bind:value={form.license} options={licenseOptions} />
			</Field>
		</FormSection>

		<FormSection title="分类" description="每篇文章归在一个分类下。" disabled={site.saving.busy}>
			<CategoryList bind:value={form.categories} {errors} />
		</FormSection>

		<FormSection title="互动" description="读者能在前台做什么。" columns={2} disabled={site.saving.busy}>
			<Checkbox name="commentsEnabled" bind:checked={form.commentsEnabled} hint="关闭后，各篇文章下都不再接收新留言。">允许文章留言</Checkbox>
			<Checkbox name="guestbookEnabled" bind:checked={form.guestbookEnabled} hint="关于页底部的留言板是否接收新留言。">开放留言板</Checkbox>
			<Checkbox name="friendApplyEnabled" bind:checked={form.friendApplyEnabled} hint="友链页底部的申请表单；关闭后只能由你手动添加。">接受友链申请</Checkbox>
		</FormSection>

		<FormSection title="作者" description="名字用作署名，链接列在关于页的「联系」里，头像给交换友链的人用；简介只写进给搜索引擎看的资料。" columns={2} disabled={site.saving.busy}>
			<Field label="名字" required error={errors['author.name']}><Input name="author.name" bind:value={form.author.name} /></Field>
			<Field label="简介" error={errors['author.bio']}><Input name="author.bio" bind:value={form.author.bio} /></Field>
			<div class="wide"><MediaRef name="author.avatar" label="头像" bind:value={form.author.avatar} {errors} /></div>
			<div class="wide links">
				<div class="links-head">
					<span class="links-title">链接</span>
					<Button size="sm" icon={Plus} name="author.links" disabled={form.author.links.length >= limits.authorLinks} onclick={model.addLink}>添加链接</Button>
				</div>
				{#if errors['author.links']}<p class="error" role="alert" transition:fold>{errors['author.links']}</p>{/if}
				<div class="rows" {@attach flow}>
					{#each form.author.links as link, index (linkKeys.at(index))}
						<div class="link-row" out:leave>
							<Field label="名称" error={errors[`author.links.${index}.label`]}>
								<Input name={`author.links.${index}.label`} placeholder="例如 GitHub" bind:value={link.label} />
							</Field>
							<Field label="网址" error={errors[`author.links.${index}.url`]}>
								<Input name={`author.links.${index}.url`} placeholder="https://" bind:value={link.url} />
							</Field>
							<Button variant="ghost" size="sm" icon={X} label={`移除第 ${index + 1} 条链接`} onclick={() => removeLink(index)} />
						</div>
					{:else}
						<p class="none">还没有链接。最多可以放 {limits.authorLinks} 条。</p>
					{/each}
				</div>
			</div>
		</FormSection>

		<FormSection title="页脚" description="留空的项不显示。" columns={2} disabled={site.saving.busy}>
			<Field label="ICP 备案号" error={errors['footer.icp']}><Input name="footer.icp" bind:value={form.footer.icp} /></Field>
			<Field label="公安联网备案号" error={errors['footer.police']}><Input name="footer.police" bind:value={form.footer.police} /></Field>
			<Field label="建站年份" hint="版权年份从它算起。" error={errors['footer.since']}>
				<Input type="number" name="footer.since" bind:value={() => form?.footer.since ?? '', (year) => { if (form) form.footer.since = year === '' ? null : Number(year); }} />
			</Field>
			<Field label="附言" error={errors['footer.note']}><Input name="footer.note" bind:value={form.footer.note} /></Field>
		</FormSection>

		<FormSection title="访问统计" description="只在前台页面上加载所填的脚本。" columns={2} disabled={site.saving.busy}>
			<div class="wide">
				<Checkbox checked={!!form.analytics} onchange={(event) => model.analytics(event.currentTarget.checked)} hint="关闭时前台不加载任何统计脚本。">启用访问统计</Checkbox>
				{#if form.analytics}
					<div class="more" transition:fold>
						<Field label="服务" error={errors['analytics.provider']}>
							<Select name="analytics.provider" bind:value={form.analytics.provider} options={providerOptions} />
						</Field>
						<Field label="站点 ID" error={errors['analytics.siteId']}><Input name="analytics.siteId" bind:value={form.analytics.siteId} /></Field>
						<div class="wide">
							<Field label="脚本地址" hint="统计服务给的 script 地址，必须是完整的网址。" error={errors['analytics.scriptUrl']}>
								<Input name="analytics.scriptUrl" placeholder="https://" bind:value={form.analytics.scriptUrl} />
							</Field>
						</div>
					</div>
				{/if}
			</div>
		</FormSection>

		<FormSection title="搜索引擎验证" description="各站长平台给的验证码，留空即不输出对应标签。" columns={2} disabled={site.saving.busy}>
			{#each verificationKeys as key (key)}
				<Field label={verificationLabels[key]} error={errors[`verification.${key}`]}>
					<Input name={`verification.${key}`} bind:value={form.verification[key]} />
				</Field>
			{/each}
		</FormSection>

		<SaveBar dirty={tracker.dirty} saved={site.saved} task={site.saving} onsave={save} onreset={site.reset} />
	{:else if !site.loading.error}
		<FormSection title="站点"><Skeleton rows={4} /></FormSection>
	{/if}
</div>

<style>
	.page {
		display: grid;
		gap: var(--s-5);
		max-inline-size: 60rem;
	}
	.links {
		display: flex;
		flex-direction: column;
		gap: var(--s-3);
	}
	.rows {
		display: grid;
		gap: var(--s-3);
	}
	.more {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--s-4) var(--s-5);
		padding-block-start: var(--s-4);
	}
	.more .wide {
		grid-column: 1 / -1;
	}
	@media (width < 48rem) {
		.more {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.links-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	.links-title {
		font-size: var(--fs--1);
		color: var(--ink-soft);
		letter-spacing: 0.06em;
	}
	.link-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) auto;
		gap: var(--s-3);
		align-items: end;
	}
	.none {
		margin: 0;
		color: var(--ink-faint);
		font-size: var(--fs--1);
	}
	.error {
		margin: 0;
		color: var(--red);
		font-size: var(--fs--1);
	}
	@media (width < 40rem) {
		.link-row {
			grid-template-columns: minmax(0, 1fr) auto;
		}
		.link-row > :global(:nth-child(2)) {
			grid-column: 1;
		}
	}
</style>
