<script lang="ts">
import { limits, siteSettingsSchema } from '@bakablog/contract';
import Plus from '@lucide/svelte/icons/plus';
import X from '@lucide/svelte/icons/x';
import { onMount } from 'svelte';
import CategoryList from '../components/CategoryList.svelte';
import Feedback from '../components/Feedback.svelte';
import MediaRef from '../components/MediaRef.svelte';
import SaveBar from '../components/system/SaveBar.svelte';
import { licenseOptions, verificationLabels } from '../components/system/site.ts';
import Button from '../components/ui/Button.svelte';
import Checkbox from '../components/ui/Checkbox.svelte';
import Field from '../components/ui/Field.svelte';
import FormSection from '../components/ui/FormSection.svelte';
import Input from '../components/ui/Input.svelte';
import { flow, fold, leave } from '../components/ui/motion.ts';
import Notice from '../components/ui/Notice.svelte';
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
const linkKeys = rowKeys();
const verificationKeys = siteSettingsSchema.shape.verification.keyof().options;

onMount(() => {
	void site.load();
});
function removeLink(index: number) {
	linkKeys.remove(index);
	model.removeLink(index);
}
</script>

<div class="page enter">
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

		<FormSection title="分类" description="每篇文章归在一个分类下，前台按这里的先后列出。" disabled={site.saving.busy}>
			<CategoryList bind:value={form.categories} {errors} />
		</FormSection>

		<FormSection title="互动" description="读者能在前台做什么。" columns={2} disabled={site.saving.busy}>
			{#if !admin.readerOrigin}
				<div class="wide">
					<Notice still tone="warn" title="读者现在还提交不了">服务器没有配置前台来源（<code>CMS_READER_ORIGIN</code>），下面几项打开了也收不到东西。</Notice>
				</div>
			{/if}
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
					<span class="ui-label">链接</span>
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
								<Input name={`author.links.${index}.url`} placeholder="https:// 或 mailto:" bind:value={link.url} />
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

		<FormSection title="访问统计" description="数一数有多少人在读，读了多久，从哪里来。" disabled={site.saving.busy}>
			{#if !admin.readerOrigin}
				<Notice still tone="warn" title="现在还记不到访问">服务器没有配置前台来源（<code>CMS_READER_ORIGIN</code>），打开了也不会有记录。</Notice>
			{/if}
			<Checkbox name="analytics" bind:checked={form.analytics} hint="关闭后不再记新的访问，已经记下的还在。">统计访问</Checkbox>
			<div class="about">
				<p>每打开一页记一次：是哪一页，什么时候，看了多久，读到哪里，从哪个网页过来，用的是手机还是电脑，什么浏览器和系统。</p>
				<p>不记是谁在看：不用 Cookie，不存 IP 地址。当天拿 IP 和浏览器算一个编号，用来数有几位访客；算的时候掺了一串只用一天的随机数，隔天再来就认不出了。</p>
				<p>搜索引擎的爬虫不算，登录过后台的浏览器也不算，你自己看多少遍都不影响数字。</p>
			</div>
		</FormSection>

		<FormSection title="搜索引擎验证" description="各站长平台给的验证码，留空即不输出对应标签。" columns={2} disabled={site.saving.busy}>
			{#each verificationKeys as key (key)}
				<Field label={verificationLabels[key]} error={errors[`verification.${key}`]}>
					<Input name={`verification.${key}`} bind:value={form.verification[key]} />
				</Field>
			{/each}
		</FormSection>

		<SaveBar what="站点设置" model={site} onsaved={() => admin.summary.load()} />
	{:else}
		<Feedback task={site.loading} quiet retry={site.load} />
		{#if !site.loading.error}<FormSection title="站点"><Skeleton rows={4} /></FormSection>{/if}
	{/if}
</div>

<style>
	.page {
		display: grid;
		gap: var(--s-5);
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
	.about {
		display: grid;
		gap: var(--s-2);
		max-inline-size: 44rem;
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	.about p {
		margin: 0;
	}
	.links-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	.link-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) auto;
		gap: var(--s-3);
		align-items: end;
	}
	.none {
		margin: 0;
		color: var(--ink-soft);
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
