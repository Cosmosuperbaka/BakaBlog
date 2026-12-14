<script lang="ts">
import type { Task } from '../lib/state.svelte.ts';
import Button from './ui/Button.svelte';
import Notice from './ui/Notice.svelte';
import Spinner from './ui/Spinner.svelte';

/**
 * 一个任务的反馈：处理中的小字、出错的提示条。字段错误逐条列出，按下就聚焦同名控件
 * （控件的 name 写成接口的字段路径）。给 retry 时提示条上多一个「重试」。
 * quiet 时不显示处理中（按钮自己已经在转圈的场合）。
 * inline 用于字段下方已经各自显示错误的表单：有字段错误时不再出现提示条，免得同一条错误说两遍。
 */
let {
	task,
	retry,
	retryLabel = '重试',
	quiet = false,
	inline = false,
}: {
	task: Task;
	retry?: (() => unknown) | undefined;
	retryLabel?: string;
	quiet?: boolean | undefined;
	inline?: boolean | undefined;
} = $props();

const fields = $derived(Object.entries(task.fields));

function locate(field: string) {
	const target = document.getElementsByName(field)[0];
	target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
	target?.focus({ preventScroll: true });
}
</script>

{#if task.busy && !quiet}
	<span class="busy" role="status"><Spinner size="0.875rem" />处理中…</span>
{/if}
{#if task.error && !(inline && fields.length)}
	<Notice
		tone="danger"
		title={task.error.code === 'network' ? '连不上服务器' : task.error.message}
		actions={retry ? again : undefined}
	>
		{#if task.error.code === 'network'}
			<p>{task.error.message}。检查网络或服务是否在运行，然后重试。</p>
		{/if}
		{#if fields.length}
			<ul class="fields">
				{#each fields as [field, message] (field)}
					<li>
						<button type="button" class="locate" onclick={() => locate(field)}>
							<span>{message}</span><code>{field}</code>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</Notice>
{/if}

{#snippet again()}
	<Button size="sm" busy={task.busy} onclick={() => retry?.()}>{retryLabel}</Button>
{/snippet}

<style>
	.busy {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	.fields {
		display: grid;
		gap: 0.15rem;
		margin: 0.25rem 0 0;
		padding: 0;
		list-style: none;
	}
	.locate {
		display: inline-flex;
		align-items: baseline;
		flex-wrap: wrap;
		gap: 0.2rem 0.6rem;
		padding: 0.1rem 0;
		border: 0;
		background: none;
		color: var(--ink);
		text-align: start;
		text-decoration: underline dotted color-mix(in oklab, var(--cinnabar) 60%, transparent);
		text-underline-offset: 0.25em;
		cursor: pointer;
	}
	.locate:hover {
		color: var(--cinnabar);
	}
	code {
		color: var(--ink-soft);
		font-size: 0.8em;
	}
</style>
