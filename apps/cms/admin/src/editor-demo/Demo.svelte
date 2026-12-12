<script lang="ts">
import type { LintIssue } from '@bakablog/contract';
import { lintPost } from '@bakablog/markdown/lint';
import type { MediaInfo, PostCard } from '@bakablog/markdown/render';
import { untrack } from 'svelte';
import { MarkdownEditor, type PickedImage, type SaveState } from '../editor/index.ts';
import { longSample, sample } from './sample.ts';

const params = new URLSearchParams(location.search);
const initialDoc = params.get('doc');

let channel = $state<'life' | 'tech'>(params.get('channel') === 'tech' ? 'tech' : 'life');
let variant = $state<'full' | 'compact'>(params.get('variant') === 'compact' ? 'compact' : 'full');
let body = $state(initialDoc === 'empty' ? '' : initialDoc === 'long' ? longSample() : sample);
let saveState = $state<SaveState>('saved');
let failUploads = $state(params.has('fail'));
let issues = $state<LintIssue[]>([]);
let saved = untrack(() => body);

const media: ReadonlyMap<string, MediaInfo> = new Map([
	['/src/editor-demo/media/plum.svg', { width: 1200, height: 800 }],
	['/src/editor-demo/media/river.svg', { width: 1200, height: 600 }],
	['/src/editor-demo/media/moon.svg', { width: 900, height: 900 }],
	['/src/editor-demo/media/upload.svg', { width: 1000, height: 700 }],
]);
const posts: ReadonlyMap<string, PostCard> = new Map([
	[
		'last-winter',
		{
			title: '去年的梅花',
			summary: '一棵老梅树从打苞到落花的四十天。',
			channel: 'life',
			publishedAt: '2025-02-14T08:00:00Z',
			dateText: '乙巳年正月十七',
		},
	],
]);

// 检查结果按页面的做法算：正文停顿一会儿再跑一次。
$effect(() => {
	const text = body;
	const timer = setTimeout(() => {
		issues = lintPost(
			{ summary: '', tags: ['梅'], body: text },
			{ mediaPaths: new Set(media.keys()), postSlugs: new Set(posts.keys()) },
		);
	}, 400);
	return () => clearTimeout(timer);
});

$effect(() => {
	if (body !== saved && saveState !== 'saving') saveState = 'dirty';
});

function save() {
	saveState = 'saving';
	const snapshot = body;
	setTimeout(() => {
		saved = snapshot;
		saveState = body === snapshot ? 'saved' : 'dirty';
	}, 700);
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let uploads = $state(0);

async function upload(file: File): Promise<PickedImage> {
	uploads++;
	await wait(1800 + Math.random() * 1200);
	if (failUploads) throw new Error('文件超过了 10 MB 的上限');
	return { path: '/src/editor-demo/media/upload.svg', alt: file.name.replace(/\.[^.]+$/, '') };
}

async function pickMedia(): Promise<PickedImage | null> {
	await wait(300);
	return { path: '/src/editor-demo/media/moon.svg', alt: '夜里的月亮' };
}

function setTheme(theme: 'light' | 'dark' | null) {
	if (theme) document.documentElement.dataset.theme = theme;
	else delete document.documentElement.dataset.theme;
}
let theme = $state<'light' | 'dark' | null>(
	(document.documentElement.dataset.theme as 'light' | 'dark' | undefined) ?? null,
);
</script>

<div class="demo">
	<header>
		<h1>编辑器演示</h1>
		<label>
			栏目
			<select bind:value={channel}>
				<option value="life">生活</option>
				<option value="tech">技术</option>
			</select>
		</label>
		<label>
			版本
			<select bind:value={variant}>
				<option value="full">写文章</option>
				<option value="compact">写短记</option>
			</select>
		</label>
		<label>
			昼夜
			<select bind:value={theme} onchange={() => setTheme(theme)}>
				<option value={null}>跟随系统</option>
				<option value="light">日间</option>
				<option value="dark">夜间</option>
			</select>
		</label>
		<div class="docs">
			<button type="button" onclick={() => (body = sample)}>示例文章</button>
			<button type="button" onclick={() => (body = longSample())}>长文</button>
			<button type="button" onclick={() => (body = '')}>清空</button>
		</div>
		<label class="check">
			<input type="checkbox" bind:checked={failUploads} />
			上传会失败
		</label>
		<span class="meta" aria-live="polite">已上传 {uploads} 次 · {body.length} 个字符</span>
	</header>

	<main class:compact={variant === 'compact'}>
		{#key variant}
			<MarkdownEditor
				bind:value={body}
				{channel}
				{variant}
				placeholder={variant === 'compact' ? '写一句此刻的话……' : '从这里开始写。行首输入 / 可以插入各种写法。'}
				{issues}
				{saveState}
				{media}
				{posts}
				{upload}
				{pickMedia}
				onsave={save}
			/>
		{/key}
	</main>
</div>

<style>
	:global(html, body) {
		margin: 0;
		block-size: 100%;
		background: var(--sand);
		color: var(--ink);
		font-family: var(--f-serif);
	}
	.demo {
		display: flex;
		flex-direction: column;
		block-size: 100dvh;
	}
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--s-2) var(--s-4);
		padding: var(--s-2) var(--s-4);
		border-block-end: 1px solid var(--line);
		font-size: var(--fs--1);
		color: var(--ink-soft);
	}
	h1 {
		margin: 0;
		color: var(--ink);
		font-size: var(--fs-0);
		font-weight: inherit;
	}
	label {
		display: inline-flex;
		align-items: center;
		gap: var(--s-1);
	}
	select,
	button {
		padding: 0.1rem 0.45rem;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-ctl);
		background: var(--chalk);
		color: var(--ink);
		font: inherit;
	}
	button {
		cursor: pointer;
	}
	button:hover {
		background: var(--chalk-lo);
	}
	.docs {
		display: inline-flex;
		gap: var(--s-1);
	}
	.meta {
		margin-inline-start: auto;
		color: var(--ink-faint);
		font-size: var(--fs--2);
	}
	main {
		flex: 1;
		min-block-size: 0;
		padding: var(--s-4);
	}
	main.compact {
		flex: none;
		block-size: 18rem;
		max-inline-size: 40rem;
		margin-inline: auto;
		inline-size: 100%;
		box-sizing: border-box;
	}
	@media (width < 40rem) {
		main {
			padding: var(--s-2);
		}
		.meta {
			display: none;
		}
	}
</style>
