<script lang="ts">
import { visitRangeSchema, visitReportQuerySchema } from '@bakablog/contract';
import RefreshCw from '@lucide/svelte/icons/refresh-cw';
import { onMount } from 'svelte';
import Feedback from '../components/Feedback.svelte';
import PageHead from '../components/shell/PageHead.svelte';
import { rebuild } from '../components/system/rebuild.ts';
import Button from '../components/ui/Button.svelte';
import EmptyState from '../components/ui/EmptyState.svelte';
import Notice from '../components/ui/Notice.svelte';
import Skeleton from '../components/ui/Skeleton.svelte';
import Tabs from '../components/ui/Tabs.svelte';
import Waiting from '../components/ui/Waiting.svelte';
import ClearDialog from '../components/visits/ClearDialog.svelte';
import Figures from '../components/visits/Figures.svelte';
import PageTable from '../components/visits/PageTable.svelte';
import Ranking from '../components/visits/Ranking.svelte';
import Trend from '../components/visits/Trend.svelte';
import { number, ranges, span } from '../components/visits/words.ts';
import { paths } from '../lib/admin.svelte.ts';
import { admin, api } from '../lib/app.ts';
import { visits } from '../lib/visits.svelte.ts';

/** 访问：有多少人在读，读了多久，从哪来。看哪一段时间写在地址里，刷新与返回都还是那一段。 */
const usual = visitReportQuerySchema.parse({}).range;
const asked = visitRangeSchema.safeParse(admin.query().get('range'));
const model = visits(api, asked.success ? asked.data : usual);
const { task } = model;
const report = $derived(model.report);
/** 眼前的数字还不是选中的那一段，或者正在重读。 */
const stale = $derived(task.busy || report?.range !== model.range);
let clearing = $state(false);

onMount(() => {
	void model.load();
});
$effect(() => {
	// 照读到的那份写，不照选中的：没读成时地址说的还是眼前这一份。
	if (!report) return;
	admin.annotate(new URLSearchParams(report.range === usual ? {} : { range: report.range }));
});

/** 为什么没有新的访问记进来。 */
const blocked = $derived.by(() => {
	if (!admin.readerOrigin)
		return {
			title: '现在还记不到访问',
			text: '服务器没有配置前台来源（CMS_READER_ORIGIN），前台报来的访问一概不收。填好后重启服务端，再重新构建前台。',
			fix: undefined,
		};
	if (model.counting === false)
		return {
			title: '统计关着',
			text: '打开之后重新构建一次前台，有人来就会接着记。',
			fix: settings,
		};
	return null;
});
const nobody = $derived.by(() => {
	if (blocked) return { title: blocked.title, description: blocked.text, actions: blocked.fix };
	const own = '登录过后台的浏览器不算，想试试就换个浏览器打开前台。';
	if (!report?.since)
		return {
			title: '还没有人来过',
			description: `前台要重新构建一次才会开始记，之后有人打开页面就会出现在这里。${own}`,
			actions: admin.deploy.hooked === false ? undefined : start,
		};
	return {
		title:
			report?.range === 'today'
				? '今天还没有人来'
				: `${ranges.find(({ key }) => key === report?.range)?.label}没有人来`,
		description: `有人打开前台的页面就会记在这里。${own}`,
		actions: everything,
	};
});
/** 从哪来只算站外的，站内互相点开的另写一句。 */
const outside = $derived(report ? report.totals.views - report.totals.inside : 0);
const sources = $derived(
	report?.sources.map(({ kind, ...source }) => ({
		...source,
		note: kind === 'direct' ? '看不出从哪个网页来' : undefined,
	})) ?? [],
);
</script>

{#snippet settings()}<Button size="sm" href={paths.site}>去设置里打开</Button>{/snippet}
{#snippet everything()}<Button onclick={() => model.pick('all')}>看全部</Button>{/snippet}
{#snippet start()}<Button busy={admin.deploy.action.busy} onclick={rebuild}>重新构建前台</Button>{/snippet}

<PageHead title="访问">
	{#snippet actions()}<Button variant="ghost" icon={RefreshCw} busy={task.busy} onclick={model.load}>刷新</Button>{/snippet}
</PageHead>

<div class="page enter">
	<div class="ranges">
		<Tabs label="看哪一段时间" items={ranges} current={model.range} onselect={model.pick} />
		{#if report}<p class="latin span">{span(report.from, report.to)}</p>{/if}
	</div>
	<Feedback {task} quiet retry={model.load} />

	{#if report}
		{@const { totals, previous } = report}
		{@const some = totals.views > 0}
		{#if blocked && (some || previous?.views)}
			<Notice still tone="warn" title={blocked.title} actions={blocked.fix}>{blocked.text}</Notice>
		{/if}
		<div class={['report enter', stale && 'stale']} aria-busy={task.busy || undefined}>
			{#if some || previous?.views}<Figures {report} />{/if}
			{#if some}
				<section>
					<h2 class="sr-only">走势</h2>
					{#key report.range}<Trend {report} />{/key}
				</section>
				{#if report.pages.length}<PageTable pages={report.pages} {totals} />{/if}
				<div class="columns">
					<Ranking
						title="来源"
						items={sources}
						total={outside}
						note={!outside
							? '都是在站内互相点开的。'
							: totals.inside
								? `另有 ${number(totals.inside)} 次是在站内互相点开的，不算来源。`
								: ''}
						few={12}
					/>
					<div class="side">
						<Ranking aside title="设备" items={report.devices} total={totals.views} few={5} />
						<Ranking aside title="浏览器" items={report.browsers} total={totals.views} few={5} />
						<Ranking aside title="系统" items={report.systems} total={totals.views} few={5} />
					</div>
				</div>
				{#if report.missing.length}
					<Ranking code title="找不到的地址" items={report.missing.map(({ path, ...item }) => ({ ...item, name: path }))} total={totals.missing} />
				{/if}
			{:else}
				<EmptyState {...nobody} />
			{/if}
			{#if report.since}
				<div class="foot">
					<p>同一天里同一个人只算一位。爬虫和登录过后台的浏览器不算。</p>
					<Button variant="ghost" size="sm" onclick={() => (clearing = true)}>删除一段时间的记录</Button>
				</div>
			{/if}
			{#if task.busy}<span class="progress"><Waiting size="100%" /></span>{/if}
		</div>
		{#if report.since}<ClearDialog bind:open={clearing} {model} since={report.since} from={report.from} to={report.to} />{/if}
	{:else if !task.error}
		<Skeleton block="22rem" rows={4} label="正在读取访问记录" />
	{/if}
</div>

<style>
	.page {
		display: grid;
		gap: var(--s-5);
	}
	.ranges {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--s-2) var(--s-5);
	}
	.span {
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	.report {
		position: relative;
		display: grid;
		gap: var(--s-7);
	}
	.report > :global(*) {
		min-inline-size: 0;
		transition: opacity var(--t-2) var(--ease-rise);
	}
	.stale > :global(:not(.progress)) {
		opacity: 0.55;
	}
	.progress {
		position: absolute;
		inset-inline: 0;
		inset-block-start: calc(-1 * var(--s-3));
		display: grid;
		color: var(--ink-soft);
	}
	.columns {
		display: grid;
		grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr);
		gap: var(--s-7);
		align-items: start;
	}
	.side {
		display: grid;
		gap: var(--s-6);
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--s-2) var(--s-5);
		color: var(--ink-soft);
		font-size: var(--fs--2);
		text-wrap: pretty;
	}
	/* 无框的按钮四周留着空，让字和左右两边的线对齐。 */
	.foot :global(button) {
		margin-inline: calc(-1 * var(--ctl-px));
	}
	@media (width < 80rem) {
		.columns {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
