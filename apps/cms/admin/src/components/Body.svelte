<script lang="ts">
import type { Channel, LintIssue } from '@bakablog/contract';
import { EditorSelection } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { onMount } from 'svelte';
import {
	type EditorVariant,
	MarkdownEditor,
	type PickedImage,
	type SaveState,
} from '../editor/index.ts';
import { api } from '../lib/app.ts';
import MediaPicker from './media/MediaPicker.svelte';
import { mediaIndex } from './media/media-index.svelte.ts';
import { siteIndex } from './post/site-index.svelte.ts';

/**
 * 正文编辑区：包一层 Markdown 编辑器，图片可以粘贴、拖入或当场上传。
 * name 写在编辑区的可编辑元素上，Feedback 按字段名定位时能找到它；locate(line) 把光标带到第 line 行。
 * 高度默认随窗口，页面可以用 --body-h 改。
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
	saveState?: SaveState | undefined;
	onsave?: (() => void) | undefined;
} = $props();

const uid = $props.id();
let host: HTMLDivElement;

function view() {
	const editor = host.querySelector<HTMLElement>('.cm-editor');
	return editor ? EditorView.findFromDOM(editor) : null;
}

export function locate(line: number) {
	const v = view();
	if (!v) return;
	const target = v.state.doc.line(Math.max(1, Math.min(line, v.state.doc.lines)));
	v.dispatch({
		selection: EditorSelection.range(target.from, target.to),
		effects: EditorView.scrollIntoView(target.from, { y: 'center' }),
	});
	host.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
	v.focus();
}

async function upload(file: File): Promise<PickedImage> {
	const media = await api.mediaUpload(file);
	mediaIndex.add(media);
	return { path: media.path, alt: file.name.replace(/\.[^.]+$/, '') };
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

// 可编辑元素由 CodeMirror 生成，挂载后补上字段名与标签，表单报错才能定位到这里。
$effect(() => {
	const field = name;
	const frame = requestAnimationFrame(() => {
		const content = host.querySelector('.cm-content');
		content?.setAttribute('name', field);
		content?.setAttribute('aria-labelledby', `${uid}-label`);
	});
	return () => cancelAnimationFrame(frame);
});

onMount(() => {
	void siteIndex.load(api);
});
</script>

<div class="body" class:bare={hideLabel}>
	<span class="label" class:sr-only={hideLabel} id={`${uid}-label`}>{label}</span>
	<div class="host" bind:this={host}>
		<MarkdownEditor
			bind:value
			{channel}
			{variant}
			{placeholder}
			{issues}
			{...saveState && { saveState }}
			{...onsave && { onsave }}
			{upload}
			{pickMedia}
			media={siteIndex.media}
			posts={siteIndex.posts}
		/>
	</div>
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
	.sr-only {
		position: absolute;
		inline-size: 1px;
		block-size: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
