<script lang="ts">
import Rocket from '@lucide/svelte/icons/rocket';
import { onMount } from 'svelte';
import Feedback from '../components/Feedback.svelte';
import OptionalText from '../components/OptionalText.svelte';
import { trackDirty } from '../components/system/dirty.svelte.ts';
import SaveBar from '../components/system/SaveBar.svelte';
import { fullTime } from '../components/time.ts';
import Badge from '../components/ui/Badge.svelte';
import Button from '../components/ui/Button.svelte';
import Checkbox from '../components/ui/Checkbox.svelte';
import FormSection from '../components/ui/FormSection.svelte';
import Notice from '../components/ui/Notice.svelte';
import { ask } from '../components/ui/overlays.svelte.ts';
import Panel from '../components/ui/Panel.svelte';
import Skeleton from '../components/ui/Skeleton.svelte';
import { paths } from '../lib/admin.svelte.ts';
import { api } from '../lib/app.ts';
import { deployments } from '../lib/operations.svelte.ts';
import { deploySettings } from '../lib/settings.svelte.ts';

const model = deploySettings(api);
const tester = deployments(api);
const tracker = trackDirty(() => model.form);
const configured = $derived(!!model.form?.hookUrl);

onMount(() => {
	void model.load();
	return tester.dispose;
});

async function test() {
	const confirmed = await ask({
		title: '发送一次测试部署？',
		message: '会向钩子发送一次真实的请求，部署平台收到后会开始构建前台。结果会记在部署记录里。',
		confirm: '发送',
	});
	if (confirmed) await tester.trigger();
}
</script>

<svelte:window onbeforeunload={(event) => tracker.dirty && event.preventDefault()} />

<div class="page">
	<Feedback task={model.task} quiet retry={model.load} />

	{#if model.form}
		<FormSection title="部署钩子" description="内容发布后，由它通知托管平台重新构建前台。" disabled={model.task.busy}>
			<OptionalText
				name="hookUrl"
				label="钩子地址"
				placeholder="https://"
				hint="托管平台给的构建钩子。留空时发布内容不会触发重建，只能靠手动部署。"
				error={model.task.fields.hookUrl}
				bind:value={model.form.hookUrl}
			/>
			<Notice tone="warn" title="钩子地址等同于密码">
				<p>平台往往把凭据放在地址里，谁拿到这条地址就能随意触发构建。它只在管理界面里出现，不会进入前台与导出的内容。服务端只接受运维预先允许的来源，换到新的平台需要先让运维放行。</p>
			</Notice>
			<Checkbox name="autoDeploy" bind:checked={model.form.autoDeploy} hint="文章、短记、相册的公开内容变化后，一秒内自动通知平台；定时发布到点后也会触发。">自动部署</Checkbox>
		</FormSection>

		<Panel title="试一下" description="用保存好的钩子地址发一次部署请求，确认它通着。">
			<div class="test">
				<div class="test-action">
					<Button
						icon={Rocket}
						busy={tester.action.busy}
						disabled={!configured || tracker.dirty}
						onclick={test}
					>发送测试部署</Button>
					{#if !configured}
						<span class="note">还没有保存钩子地址。</span>
					{:else if tracker.dirty}
						<span class="note">钩子有改动，先保存再试。</span>
					{/if}
				</div>
				<Feedback task={tester.action} quiet retry={test} />
				{#if tester.last}
					{@const result = tester.last}
					<Notice tone={result.ok ? 'ok' : 'danger'} title={result.ok ? '平台已接受请求' : '钩子请求失败'}>
						<p>
							{result.message}
							{#if result.httpStatus}<Badge tone={result.ok ? 'ok' : 'danger'}>HTTP {result.httpStatus}</Badge>{/if}
							<time datetime={result.createdAt}>{fullTime(result.createdAt)}</time>
						</p>
						<p class="after">「已接受」只表示平台收下了请求，构建是否成功要到平台那边看。<a href={paths.deploy}>查看部署记录</a></p>
					</Notice>
				{/if}
			</div>
		</Panel>

		<SaveBar dirty={tracker.dirty} saved={model.saved} busy={model.task.busy} onsave={model.save} onreset={model.load} />
	{:else if model.task.busy || !model.task.error}
		<Panel title="部署钩子"><Skeleton rows={3} /></Panel>
	{/if}
</div>

<style>
	.page {
		display: grid;
		gap: var(--s-5);
		max-inline-size: 48rem;
	}
	.test {
		display: grid;
		gap: var(--s-3);
	}
	.test-action {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--s-3);
	}
	.note {
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	p {
		margin: 0;
	}
	.after {
		margin-block-start: 0.35rem;
		color: var(--ink-soft);
	}
	time {
		margin-inline-start: 0.5rem;
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
</style>
