<script lang="ts">
import Download from '@lucide/svelte/icons/download';
import FileJson from '@lucide/svelte/icons/file-json';
import FileText from '@lucide/svelte/icons/file-text';
import Images from '@lucide/svelte/icons/images';
import { onMount } from 'svelte';
import Feedback from '../components/Feedback.svelte';
import { bytes } from '../components/time.ts';
import Button from '../components/ui/Button.svelte';
import Notice from '../components/ui/Notice.svelte';
import { toast } from '../components/ui/overlays.svelte.ts';
import Panel from '../components/ui/Panel.svelte';
import { paths } from '../lib/admin.svelte.ts';
import { admin, api } from '../lib/app.ts';
import { backup } from '../lib/operations.svelte.ts';

const model = backup(api);
const stats = $derived(admin.summary.stats);
// 刚传过图的，概况里的张数还是旧的。
onMount(() => void admin.summary.load());

async function download() {
	if (await model.download()) toast('备份已生成，浏览器正在保存');
}
</script>

<div class="page enter">
	<Panel title="内容与媒体备份" description="把所有内容连同媒体文件打成一个 ZIP，存到你自己的电脑上。">
		<ul class="parts">
			<li>
				<FileJson size={20} strokeWidth={1.5} aria-hidden="true" />
				<div><strong>结构化数据</strong><span>文章、关于页、友链、设置与留言，文章含全部历史版本。访问记录另成一份表格。</span></div>
			</li>
			<li>
				<FileText size={20} strokeWidth={1.5} aria-hidden="true" />
				<div><strong>逐篇 Markdown</strong><span>每篇文章一个文件，状态、地址与时间写在文件头里，换个工具也能直接读。</span></div>
			</li>
			<li>
				<Images size={20} strokeWidth={1.5} aria-hidden="true" />
				<div><strong>媒体文件</strong><span>上传过的全部图片，保持原文件。{#if stats?.media}共 {stats.media}&nbsp;张，{bytes(stats.mediaBytes)}。{/if}</span></div>
			</li>
		</ul>
		<div class="act">
			<Button variant="primary" icon={Download} busy={model.task.busy} onclick={download}>下载内容与媒体备份</Button>
			<span class="note">整站恢复需要同时还原数据库与媒体卷。</span>
		</div>
		{#if model.missing}
			<Notice tone="warn">
				有 {model.missing} 个媒体文件在服务器上找不到或不完整，没有打进这份备份。是哪几个，见压缩包里的 missing.txt。
			</Notice>
		{/if}
		<Feedback task={model.task} quiet retry={download} />
	</Panel>

	<Panel title="关于恢复">
		<div class="about">
			<p>这份备份用来存档、迁移和离线阅读，管理界面不提供一键导入。需要整站恢复时，由部署这套后台的人把数据库与媒体目录作为同一份数据整卷还原，停写之后再做，免得内容记录和图片对不上。</p>
			<Notice still tone="info" title="留言里的读者信息不会进入备份">
				<p>备份不含留言的来源散列、提交指纹与限流记录，也不含散列密钥。</p>
			</Notice>
			<p class="note">每次下载都会记入<a href={paths.activity}>操作记录</a>。</p>
		</div>
	</Panel>
</div>

<style>
	.page {
		display: grid;
		gap: var(--s-5);
	}
	/* 一份备份里的三样东西并排成栏，中间隔一条细线。 */
	.parts {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		margin: 0 0 var(--s-5);
		padding: 0;
		list-style: none;
	}
	.parts li {
		display: grid;
		gap: var(--s-3);
		align-content: start;
		padding-inline: var(--s-5);
	}
	.parts li:first-child {
		padding-inline-start: 0;
	}
	.parts li + li {
		border-inline-start: 1px solid var(--line);
	}
	.parts div {
		display: grid;
		gap: 0.25rem;
	}
	.parts span,
	.note {
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	.act {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--s-3);
	}
	.about {
		display: grid;
		gap: var(--s-3);
		max-inline-size: 44rem;
	}
	.about p {
		margin: 0;
	}
	@media (width < 48rem) {
		.parts {
			grid-template-columns: minmax(0, 1fr);
			gap: var(--s-4);
		}
		.parts li {
			grid-template-columns: auto minmax(0, 1fr);
			padding-inline: 0;
		}
		.parts li + li {
			border-inline-start: 0;
		}
	}
</style>
