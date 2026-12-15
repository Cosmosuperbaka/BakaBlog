<script lang="ts">
import type { Channel, LintIssue } from '@bakablog/contract';
import { onMount } from 'svelte';
import type { EditorVariant, PickedImage, SaveState } from '../editor/index.ts';
import { mediaIndex } from '../lib/media-index.svelte.ts';
import { siteIndex } from '../lib/site-index.svelte.ts';
import MediaPicker from './media/MediaPicker.svelte';
import Button from './ui/Button.svelte';
import Notice from './ui/Notice.svelte';
import Skeleton from './ui/Skeleton.svelte';

/**
 * 正文编辑区：包一层 Markdown 编辑器，图片可以粘贴、拖入或当场上传。
 * name 写在编辑区的可编辑元素上，Feedback 按字段名定位时能找到它；locate(line) 把光标带到第 line 行。
 * 高度默认随窗口，页面可以用 --body-h 改。
 * 编辑器（CodeMirror 与预览）体积大，只在真正要写正文时才加载，加载期间占住同样高度的骨架。
 */
let {
	value = $bindable(),
	name = 'body',
	label = '正文',
	hideLabel = false,
	channel = 'life',
	variant = 'full',
	placeholder = '',
	issues = [],
	error,
	saveState,
	onsave,
}: {
	value: string;
	name?: string;
	label?: string;
	/** 页面自己已经交代了这是正文时，只给读屏留下标签。 */
	hideLabel?: boolean;
	channel?: Channel;
	variant?: EditorVariant;
	placeholder?: string;
	issues?: readonly LintIssue[];
	/** 正文字段的服务端错误，显示在编辑区下面。 */
	error?: string | undefined;
	saveState?: SaveState | undefined;
	onsave?: (() => void) | undefined;
} = $props();

const uid = $props.id();
let host: HTMLDivElement;

// 动态加载编辑器模块；失败（断网、发布后旧分块已换）时给出重试，而不是留一块空白。
const loadEditor = () => import('../editor/MarkdownEditor.svelte');
let editor = $state(loadEditor());
const reload = () => (editor = loadEditor());

async function view() {
	const [{ EditorView }] = await Promise.all([import('@codemirror/view'), editor]);
	const dom = host.querySelector<HTMLElement>('.cm-editor');
	return dom ? EditorView.findFromDOM(dom) : null;
}

export async function locate(line: number) {
	const [{ EditorSelection }, { EditorView }, v] = await Promise.all([
		import('@codemirror/state'),
		import('@codemirror/view'),
		view(),
	]);
	if (!v) return;
	const target = v.state.doc.line(Math.max(1, Math.min(line, v.state.doc.lines)));
	v.dispatch({
		selection: EditorSelection.range(target.from, target.to),
		effects: EditorView.scrollIntoView(target.from, { y: 'center' }),
	});
	host.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
	v.focus();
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

// 可编辑元素由 CodeMirror 生成，而编辑器是按需加载的，不知道哪一刻才出现；
// 盯着编辑区，生成后补上字段名与标签，表单报错才能定位到这里，读屏也认得外面的标签。
function annotate(node: HTMLElement) {
	const field = name;
	const labelledby = `${uid}-label`;
	const apply = () => {
		const content = node.querySelector('.cm-content');
		if (content?.getAttribute('name') !== field) content?.setAttribute('name', field);
		if (content?.getAttribute('aria-labelledby') !== labelledby)
			content?.setAttribute('aria-labelledby', labelledby);
	};
	apply();
	const observer = new MutationObserver(apply);
	observer.observe(node, { childList: true, subtree: true });
	return () => observer.disconnect();
}

onMount(() => {
	void siteIndex.load();
});
</script>

<div class="body" class:bare={hideLabel}>
	<span class="label" class:sr-only={hideLabel} id={`${uid}-label`}>{label}</span>
	<div class="host" bind:this={host} {@attach annotate}>
		{#await editor}
			<Skeleton block="var(--body-h, clamp(26rem, 68vh, 52rem))" label="正在载入编辑器" />
		{:then { default: MarkdownEditor }}
			<MarkdownEditor
				bind:value
				{channel}
				{variant}
				{placeholder}
				{issues}
				{...saveState && { saveState }}
				{...onsave && { onsave }}
				upload={mediaIndex.upload}
				{pickMedia}
				media={siteIndex.media}
				posts={siteIndex.posts}
			/>
		{:catch}
			<Notice tone="danger" title="编辑器没有载入">
				<p>网络不太稳，或者后台刚刚更新过。重试一次，仍不行就刷新页面。</p>
				{#snippet actions()}<Button size="sm" onclick={reload}>重试</Button>{/snippet}
			</Notice>
		{/await}
	</div>
	{#if error}<p class="error" role="alert">{error}</p>{/if}
</div>

<MediaPicker
	bind:open={picking}
	title="插入一张图"
	onpick={([media]) => media && finish({ path: media.path, alt: media.filename.replace(/\.[^.]+$/, '') })}
	onclose={() => finish(null)}
/>

<style>
	.body {
		display: grid;
		grid-template-rows: auto minmax(0, 1fr);
		gap: 0.5rem;
		min-inline-size: 0;
	}
	.bare {
		grid-template-rows: minmax(0, 1fr);
	}
	.label {
		color: var(--ink);
		font-size: var(--fs--1);
		letter-spacing: 0.05em;
	}
	.host {
		block-size: var(--body-h, clamp(26rem, 68vh, 52rem));
		min-inline-size: 0;
	}
	.error {
		margin: 0;
		color: var(--cinnabar);
		font-size: var(--fs--1);
	}
	.sr-only {
		position: absolute;
		inline-size: 1px;
		block-size: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
