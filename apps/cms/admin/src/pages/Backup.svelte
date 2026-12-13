<script lang="ts">
import Download from '@lucide/svelte/icons/download';
import FileJson from '@lucide/svelte/icons/file-json';
import FileText from '@lucide/svelte/icons/file-text';
import Images from '@lucide/svelte/icons/images';
import Feedback from '../components/Feedback.svelte';
import Button from '../components/ui/Button.svelte';
import Notice from '../components/ui/Notice.svelte';
import { toast } from '../components/ui/overlays.svelte.ts';
import Panel from '../components/ui/Panel.svelte';
import { paths } from '../lib/admin.svelte.ts';
import { api } from '../lib/app.ts';
import { backup } from '../lib/operations.svelte.ts';

const model = backup(api);

async function download() {
	if (await model.download()) toast('备份已生成，浏览器正在保存');
}
</script>

<div class="page">
	<Panel title="整站备份" description="把所有内容连同媒体文件打成一个 ZIP，存到你自己的电脑上。">
		<ul class="parts">
			<li>
				<FileJson size={20} strokeWidth={1.5} aria-hidden="true" />
				<div><strong>结构化数据</strong><span>文章、短记、相册、作品、友链、页面与留言，文章含全部历史版本。</span></div>
			</li>
			<li>
				<FileText size={20} strokeWidth={1.5} aria-hidden="true" />
				<div><strong>逐篇 Markdown</strong><span>每篇文章一个文件，状态、地址与时间写在文件头里，换个工具也能直接读。</span></div>
			</li>
			<li>
				<Images size={20} strokeWidth={1.5} aria-hidden="true" />
				<div><strong>媒体文件</strong><span>上传过的全部图片，保持原文件。</span></div>
			</li>
		</ul>
		<div class="act">
			<Button variant="primary" icon={Download} busy={model.task.busy} onclick={download}>下载整站备份</Button>
			<span class="note">文件较大时需要等一会儿；下载期间继续编辑不会影响这份备份。</span>
		</div>
		<Feedback task={model.task} quiet retry={download} />
	</Panel>

	<Panel title="关于恢复">
		<div class="about">
			<p>这份备份用来存档、迁移和离线阅读，管理界面不提供一键导入。需要整站恢复时，由部署这套后台的人把数据库与媒体目录作为同一份数据整卷还原，停写之后再做，免得内容记录和图片对不上。</p>
			<Notice tone="info" title="留言里的读者信息不会进入备份">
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
		max-inline-size: 48rem;
	}
	.parts {
		display: grid;
		gap: var(--s-4);
		margin: 0 0 var(--s-5);
		padding: 0;
		list-style: none;
	}
	.parts li {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: var(--s-3);
		align-items: start;
		color: var(--gamboge);
	}
	.parts div {
		display: grid;
		gap: 0.1rem;
		color: var(--ink);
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
	}
	.about p {
		margin: 0;
	}
</style>
