<script lang="ts">
import type { LintIssue } from '@bakablog/contract';
import { onMount, type Snippet } from 'svelte';
import { loadSurface, type MakeSurface, prefetchSurface } from '../editor/surfaces.ts';
import type { EditorMode, PickedImage } from '../editor/types.ts';
import { admin } from '../lib/app.ts';
import { mediaIndex } from '../lib/media-index.svelte.ts';
import { siteIndex } from '../lib/site-index.svelte.ts';
import MediaPicker from './media/MediaPicker.svelte';
import Button from './ui/Button.svelte';
import { fold } from './ui/motion.ts';
import Notice from './ui/Notice.svelte';
import { toast } from './ui/overlays.svelte.ts';
import Segmented from './ui/Segmented.svelte';
import Skeleton from './ui/Skeleton.svelte';

/**
 * 正文编辑区：按需加载编辑器，把选图、上传与站内索引接给它。
 * name 写在当前模式的可编辑元素上，Feedback 按字段名定位时能找到它；locate(line) 把光标带到第 line 行。
 * 默认自带标签、模式切换与预览按钮；文章页把它们放在自己的顶栏里，用 bare 去掉。
 */
let {
	value = $bindable(),
	mode = $bindable('visual'),
	previewing = $bindable(false),
	name = 'body',
	label = '正文',
	bare = false,
	placeholder = '',
	issues = [],
	title = '',
	error,
	header,
	online,
}: {
	value: string;
	mode?: EditorMode;
	previewing?: boolean;
	name?: string;
	label?: string;
	bare?: boolean;
	placeholder?: string;
	issues?: readonly LintIssue[];
	title?: string;
	/** 正文字段的服务端错误，显示在编辑区下面。 */
	error?: string | undefined;
	header?: Snippet | undefined;
	online?: ((line: number) => void) | undefined;
} = $props();

const uid = $props.id();
const modes: { value: EditorMode; label: string }[] = [
	{ value: 'visual', label: '可视' },
	{ value: 'source', label: 'Markdown' },
];

const other = (now: EditorMode): EditorMode => (now === 'visual' ? 'source' : 'visual');
/** 正在用的编辑面。mode 是想要的方式，新的取回来以前两者可以不同，原来的一直能写。 */
let current = $state.raw<{ mode: EditorMode; make: MakeSurface }>();
// 动态加载编辑器与编辑面；失败（断网、发布后旧分块已换）时给出重试，而不是留一块空白。
async function load() {
	const now = mode;
	const [{ default: Editor }, make] = await Promise.all([
		import('../editor/Editor.svelte'),
		loadSurface(now),
	]);
	current = { mode: now, make };
	prefetchSurface(other(now));
	return Editor;
}
let editor = $state(load());
$effect(() => {
	const next = mode;
	if (!current || next === current.mode) return;
	loadSurface(next).then(
		(make) => {
			if (mode === next) current = { mode: next, make };
		},
		() => {
			if (mode !== next || !current) return;
			mode = current.mode;
			toast('另一种编辑方式没有载入，先留在这里。检查网络后再切一次。', 'danger');
		},
	);
});
let instance = $state<{ locate(line: number): void; focus(): void }>();

export function locate(line: number) {
	instance?.locate(line);
}
export function focus() {
	instance?.focus();
}

// 编辑器要一个返回所选图片的函数；对话框是声明式的，用一个待兑现的 resolve 把两边接起来。
let picking = $state(false);
let settle: ((picked: PickedImage | null) => void) | null = null;
function pickMedia(): Promise<PickedImage | null> {
	settle?.(null);
	picking = true;
	return new Promise((resolve) => (settle = resolve));
}
function finish(picked: PickedImage | null) {
	settle?.(picked);
	settle = null;
}

onMount(() => {
	void siteIndex.load();
});
</script>

<div class="body" class:bare>
	<div class="head">
		<span class="label" id={`${uid}-label`}>{label}</span>
		{#if !bare}
			<Segmented size="sm" label="编辑方式" options={modes} bind:value={mode} />
			<Button size="sm" onclick={() => (previewing = true)}>预览</Button>
		{/if}
	</div>
	{#await editor}
		<Skeleton block="24rem" label="正在载入编辑器" />
	{:then Editor}
		{#if current}
			<Editor
				bind:this={instance}
				bind:value
				bind:previewing
				mode={current.mode}
				make={current.make}
				attributes={{ name, role: 'textbox', 'aria-multiline': 'true', 'aria-labelledby': `${uid}-label` }}
				{placeholder}
				{issues}
				{title}
				{header}
				{online}
				{pickMedia}
				upload={mediaIndex.upload}
				notify={(message) => toast(message, 'danger')}
				media={siteIndex.media}
				posts={siteIndex.posts}
				readerOrigin={admin.readerOrigin}
			/>
		{/if}
	{:catch}
		<Notice tone="danger" title="编辑器没有载入">
			<p>网络不太稳，或者后台刚刚更新过。重试一次，仍不行就刷新页面。</p>
			{#snippet actions()}<Button size="sm" onclick={() => (editor = load())}>重试</Button>{/snippet}
		</Notice>
	{/await}
	{#if error}<p class="error" role="alert" transition:fold>{error}</p>{/if}
</div>

<MediaPicker
	bind:open={picking}
	title="插入一张图"
	onpick={(media) => finish({ path: media.path, alt: media.filename.replace(/\.[^.]+$/, '') })}
	onclose={() => finish(null)}
/>

<style>
	.body {
		min-inline-size: 0;
	}
	/* 单独用在表单里时，窗口下沿留给保存条，编辑器的底栏不再吸附。 */
	.body:not(.bare) {
		--foot-position: static;
		border: 1px solid var(--ink);
		background: var(--paper-hi);
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.625rem;
		padding: 0.625rem 1.25rem;
		border-block-end: 1px solid var(--ink);
		background: var(--paper);
	}
	.label {
		margin-inline-end: auto;
		font-family: var(--f-bold);
		font-weight: 700;
	}
	@media (width < 30rem) {
		.head {
			justify-content: space-between;
		}
		.label {
			flex: 1 0 100%;
		}
	}
	.bare > .head {
		position: absolute;
		inline-size: 1px;
		block-size: 1px;
		padding: 0;
		overflow: hidden;
		clip-path: inset(50%);
	}
	.error {
		margin: 0;
		padding: 0.625rem 1.25rem;
		color: var(--red);
		font-size: var(--fs--1);
	}
</style>
