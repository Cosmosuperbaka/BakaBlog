<script lang="ts">
import { paths } from '../../lib/admin.svelte.ts';
import { admin } from '../../lib/app.ts';
import { rebuild } from '../system/rebuild.ts';
import Count from '../ui/Count.svelte';
import { fold, glide } from '../ui/motion.ts';
import ThemeToggle from '../ui/ThemeToggle.svelte';
import { type Section, sections } from './nav.ts';

/**
 * 侧栏：品牌、六项导航，底部是未同步的改动与「重新构建前台」，再下面是昼夜、前台与退出。
 * 宽窗口常驻，窄窗口装进抽屉。
 */
let { current }: { current: Section | null } = $props();
const stats = $derived(admin.summary.stats);
const site = $derived(admin.readerOrigin);
const deploy = admin.deploy;

function count(key: Section) {
	if (!stats) return '';
	if (key === 'posts') {
		const { draft, scheduled, published } = stats.posts;
		return String(draft + scheduled + published);
	}
	if (key === 'friends' && stats.pendingFriendApplications)
		return `${stats.pendingFriendApplications} 待审`;
	if (key === 'comments' && stats.pendingComments) return `${stats.pendingComments} 待审`;
	return '';
}
const pending = $derived(stats?.pendingChanges ?? 0);
/** 刚装好、什么都没发布过：没有改动要同步，但前台也还不存在。 */
const unbuilt = $derived(!pending && stats?.lastDeploy === null);
</script>

<div class="sidebar">
	<a class="brand" href={paths.posts}>
		<span class="name">BakaBlog</span><span class="tag">后台</span>
	</a>
	<nav aria-label="管理界面">
		<ul {@attach glide('sidebar', '::before')}>
			{#each sections as item (item.key)}
				{@const text = count(item.key)}
				<li>
					<a class={['link', current === item.key && 'on']} href={paths[item.href]} aria-current={current === item.key ? 'page' : undefined}>
						<span>{item.label}</span>
						{#if text}<span class="count latin"><Count value={text} /></span>{/if}
					</a>
				</li>
			{/each}
		</ul>
	</nav>
	<div class="sync">
		<p class="state" role="status">
			<span class={['dot', !stats || unbuilt ? 'idle' : !pending && stats.lastDeploy?.ok !== false && 'done']} aria-hidden="true"></span>
			{#if !stats}
				<span class="appear">正在读取同步状态</span>
			{:else if stats.lastDeploy?.ok === false}
				<a class="appear" href={paths.deploy}>上一次构建请求没有成功</a>
			{:else if pending}
				<span class="appear">有 <Count value={pending} /> 处改动未同步到前台</span>
			{:else if unbuilt}
				<span class="appear">前台还没有构建过</span>
			{:else}
				<span class="appear">前台已是最新</span>
			{/if}
		</p>
		<button
			type="button"
			class="rebuild"
			disabled={deploy.action.busy || deploy.hooked === false}
			aria-busy={deploy.action.busy || undefined}
			title={deploy.hooked === false ? '先在设置里填好部署钩子' : undefined}
			onclick={rebuild}
		>{deploy.action.busy ? '正在通知构建…' : '重新构建前台'}</button>
		{#if deploy.action.error}<p class="error" role="alert" transition:fold>{deploy.action.error.message}</p>{/if}
		{#if deploy.hooked === false}<p class="hint" transition:fold>还没有部署钩子，<a href={paths.deploy}>去设置</a>。</p>{/if}
	</div>
	<div class="tools">
		<ThemeToggle withLabel />
		{#if site}<a class="tool" href={site} target="_blank" rel="noopener">前台 ↗</a>{/if}
		<button type="button" class="tool" disabled={admin.auth.busy} onclick={admin.logout}>退出</button>
	</div>
</div>

<style>
	.sidebar {
		display: flex;
		flex-direction: column;
		gap: var(--s-6);
		block-size: 100%;
		overflow-y: auto;
		padding: var(--s-6) var(--s-5) var(--s-4);
		background-color: var(--paper-lo);
	}
	.brand {
		display: flex;
		align-items: baseline;
		gap: 0.625rem;
		text-decoration: none;
	}
	.name {
		font-family: var(--f-latin);
		font-weight: 900;
		font-style: italic;
		font-size: 1.875rem;
		letter-spacing: -0.02em;
		line-height: 1;
	}
	.tag {
		color: var(--red);
		font-size: var(--fs--2);
		letter-spacing: 0.2em;
	}
	ul {
		display: grid;
		gap: var(--s-1);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.link {
		position: relative;
		isolation: isolate;
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-block-size: 2.75rem;
		padding-inline: 0.875rem;
		font-family: var(--f-bold);
		font-weight: 700;
		text-decoration: none;
		transition:
			background-color var(--t-1) var(--ease-rise),
			color var(--t-1) var(--ease-rise);
	}
	.link:hover {
		background-color: var(--hover);
		color: var(--ink);
	}
	/* 当前项墨底纸字：不只靠颜色，底色整块换掉。底色画在伪元素里，换项时整块滑过去。 */
	.on,
	.on:hover {
		background-color: transparent;
		color: var(--paper);
		transition: color var(--t-2) var(--ease-rise);
	}
	.on::before {
		content: "";
		position: absolute;
		inset: 0;
		z-index: -1;
		background-color: var(--ink);
	}
	.link:focus-visible {
		outline-offset: -2px;
	}
	.count {
		font-weight: 400;
		font-size: 0.875rem;
	}
	.sync {
		display: grid;
		gap: var(--s-3);
		margin-block-start: auto;
		padding-block-start: var(--s-4);
		border-block-start: var(--rule);
	}
	.state {
		display: flex;
		align-items: center;
		gap: var(--s-2);
		font-size: 0.875rem;
	}
	.dot {
		flex: none;
		inline-size: 0.5rem;
		block-size: 0.5rem;
		border-radius: 50%;
		background-color: var(--red);
		transition: background-color var(--t-3) var(--ease-rise);
	}
	.dot.done {
		background-color: var(--green);
	}
	.dot.idle {
		background-color: var(--ink-faint);
	}
	.rebuild {
		inline-size: 100%;
		min-block-size: var(--ctl-h);
		border: var(--rule);
		background-color: var(--paper);
		font-family: var(--f-bold);
		font-weight: 700;
		cursor: pointer;
		transition: background-color var(--t-1) var(--ease-rise);
	}
	.rebuild:hover:not(:disabled) {
		background-color: var(--paper-hi);
	}
	.rebuild:disabled {
		color: var(--ink-soft);
		cursor: not-allowed;
	}
	.rebuild[aria-busy] {
		cursor: progress;
	}
	.error,
	.hint {
		font-size: var(--fs--2);
		line-height: 1.6;
	}
	.error {
		color: var(--red);
	}
	.hint {
		color: var(--ink-soft);
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--s-1);
		margin-inline: calc(-1 * var(--s-2));
	}
	.tool {
		display: inline-flex;
		align-items: center;
		block-size: var(--ctl-h);
		padding-inline: var(--s-2);
		border: 0;
		background: none;
		color: var(--ink-soft);
		font-size: var(--fs--1);
		text-decoration: none;
		cursor: pointer;
		transition: color var(--t-1) var(--ease-rise);
	}
	.tool:last-child {
		margin-inline-start: auto;
	}
	.tool:hover:not(:disabled) {
		color: var(--red);
	}
	.tool:disabled {
		cursor: progress;
	}
</style>
