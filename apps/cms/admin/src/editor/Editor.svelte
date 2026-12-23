<script lang="ts">
import type { Snippet } from 'svelte';
import { untrack } from 'svelte';
import '@bakablog/design/prose.css';
import './visual/visual.css';
import { sourceSurface } from './cm/surface.ts';
import { linkTarget } from './link.ts';
import LinkBox from './parts/LinkBox.svelte';
import PreviewDialog from './parts/PreviewDialog.svelte';
import SlashMenu from './parts/SlashMenu.svelte';
import Toolbar from './parts/Toolbar.svelte';
import { filterSlash, type SlashItem, slashItems, slashMenuId, slashOptionId } from './slash.ts';
import type {
	Active,
	EditorMode,
	LinkRequest,
	LintIssue,
	MediaInfo,
	PickedImage,
	PostCard,
	SlashState,
	Surface,
	SurfaceHost,
} from './types.ts';
import { visualSurface } from './visual/surface.ts';

/**
 * 正文编辑器：可视与 Markdown 两种编辑面共用工具条、插入菜单与预览，值始终是 Markdown。
 * 切换模式时由当前的正文重建编辑面，光标留在同一行。
 */
let {
	value = $bindable(),
	mode = 'visual',
	previewing = $bindable(false),
	attributes,
	placeholder = '',
	issues = [],
	title = '',
	status = '',
	header,
	media,
	posts,
	readerOrigin,
	upload,
	pickMedia,
	notify,
	online,
}: {
	value: string;
	mode?: EditorMode;
	previewing?: boolean;
	/** 写在可编辑元素上的属性：字段名与标签关联。 */
	attributes: Record<string, string>;
	placeholder?: string;
	issues?: readonly LintIssue[];
	/** 预览里排在正文上面的标题。 */
	title?: string;
	/** 底栏右侧的一句话，例如「已同步到草稿」。 */
	status?: string;
	/** 工具条与正文之间的内容，文章页放标题。 */
	header?: Snippet | undefined;
	media: ReadonlyMap<string, MediaInfo>;
	posts: ReadonlyMap<string, PostCard>;
	/** 前台的地址，打开站内链接时用；没有配置时是 null。 */
	readerOrigin: string | null;
	upload: (file: File) => Promise<PickedImage>;
	pickMedia: () => Promise<PickedImage | null>;
	notify: (message: string) => void;
	online?: ((line: number) => void) | undefined;
} = $props();

let place: HTMLDivElement;
let files: HTMLInputElement;
let surface = $state.raw<Surface | null>(null);
/** 最近一次由编辑面写回 value 的文字，用来分辨外部改动。 */
let emitted = untrack(() => value);
let line = $state(1);
let active = $state.raw<Active>({ block: 'paragraph', on: new Set() });
let link = $state.raw<LinkRequest | null>(null);
let slash = $state.raw<SlashState | null>(null);
let slashIndex = $state(0);
const options = $derived(slash ? filterSlash(slashItems, slash.query) : []);

const host: SurfaceHost = {
	get attributes() {
		return { ...attributes, 'aria-haspopup': 'listbox', 'aria-autocomplete': 'list' };
	},
	get placeholder() {
		return placeholder;
	},
	change(text) {
		emitted = text;
		value = text;
	},
	cursor(at, now) {
		active = now;
		if (at === line) return;
		line = at;
		online?.(at);
	},
	slash(state) {
		if (state?.query !== slash?.query) slashIndex = 0;
		slash = state;
	},
	slashMove(delta) {
		if (options.length) slashIndex = (slashIndex + delta + options.length) % options.length;
	},
	slashAccept() {
		const item = options[slashIndex];
		if (item) pick(item);
		else surface?.closeSlash();
	},
	link: (request) => (link = request),
	open(href) {
		const url = linkTarget(href, readerOrigin);
		if (url) window.open(url, '_blank', 'noopener');
		else if (href.startsWith('/')) notify('还不知道前台的地址，站内链接打不开。');
		else notify('这个链接要到预览里点。');
	},
	preview: () => (previewing = !previewing),
	upload: (file) => upload(file),
	notify: (message) => notify(message),
	context: () => ({ media, posts }),
};

$effect(() => {
	const make = mode === 'visual' ? visualSurface : sourceSurface;
	return untrack(() => {
		const again = line > 1;
		const at = line;
		// ProseMirror 销毁后会把类名与 contenteditable 留在挂载的元素上，所以每次都给一个新的。
		const target = place.appendChild(document.createElement('div'));
		const made = make(target, value, host);
		emitted = value;
		surface = made;
		if (again) made.reveal(at);
		return () => {
			slash = null;
			link = null;
			surface = null;
			made.destroy();
			target.remove();
		};
	});
});
// 页面换了正文（恢复历史版本、处理冲突）：整篇替换。
$effect(() => {
	const next = value;
	const now = surface;
	if (!now || next === emitted) return;
	emitted = next;
	untrack(() => now.set(next));
});
// 菜单开着时焦点仍在正文里，读屏靠这两个属性念出选中的那一项。
const option = $derived(options[slashIndex]);
$effect(() => {
	const now = surface;
	const menu: Record<string, string> = option
		? { 'aria-controls': slashMenuId, 'aria-activedescendant': slashOptionId(option) }
		: {};
	untrack(() => now?.describe(menu));
});
$effect(() => {
	const list = issues;
	const now = surface;
	if (now) untrack(() => now.setIssues(list));
});

export function locate(at: number) {
	surface?.reveal(at);
}
export function focus() {
	surface?.focus();
}

function closeLink(back: boolean) {
	link?.done();
	link = null;
	if (back) surface?.focus();
}
async function image() {
	const picked = await pickMedia();
	if (picked) surface?.insertImage(picked);
	else surface?.focus();
}
function pick(item: SlashItem) {
	if (!item.action) {
		surface?.pickSlash(item);
		return;
	}
	surface?.pickSlash(null);
	if (item.action === 'upload') files.click();
	else void image();
}
</script>

<div class="editor">
	<Toolbar {active} onrun={(command) => surface?.run(command)} onimage={image} />
	{@render header?.()}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="surface" data-mode={mode} bind:this={place} onfocusout={() => surface?.closeSlash()}></div>
	<footer>
		<p class="tip">支持 Markdown 快捷键：<kbd>#</kbd> 标题　<kbd>-</kbd> 列表　<kbd>```</kbd> 代码块　<kbd>/</kbd> 插入</p>
		<p>第 <span class="num">{line}</span> 行{status ? ` · ${status}` : ''}</p>
	</footer>
</div>

<input
	bind:this={files}
	type="file"
	accept="image/*"
	multiple
	hidden
	onchange={(event) => {
		const list = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		if (list.length) surface?.uploadImages(list);
	}}
/>
{#if slash}
	<SlashMenu items={options} index={slashIndex} query={slash.query} at={slash.at} onpick={pick} onhover={(index) => (slashIndex = index)} />
{/if}
<p class="sr-only" role="status">{slash && !option ? `没有和「${slash.query}」对得上的写法，按 Esc 关闭。` : ''}</p>
{#if link}
	{#key link}<LinkBox request={link} {readerOrigin} onclose={closeLink} />{/key}
{/if}
{#if previewing}
	<PreviewDialog {title} {value} {media} {posts} {readerOrigin} onclose={() => { previewing = false; surface?.focus(); }} />
{/if}

<style>
	.editor {
		--editor-pad: 1.25rem;
		--tools-h: 3.375rem;
		display: flex;
		flex-direction: column;
		min-inline-size: 0;
		min-block-size: var(--editor-min, 28rem);
		background: var(--paper-hi);
		animation: ui-appear var(--t-3) var(--ease-rise);
	}
	.surface {
		display: grid;
		flex: 1;
		min-inline-size: 0;
		padding: 1.25rem var(--editor-pad) 4rem;
	}
	/* 换一种编辑方式就是换一个编辑面，新的一面原地显出来。 */
	.surface > :global(div) {
		min-inline-size: 0;
		animation: ui-appear var(--t-3) var(--ease-rise);
	}
	/* 两边各让出行号那么宽，源码与标题、与可视模式的正文落在同一列。 */
	[data-mode='source'] > :global(div) {
		display: grid;
		inline-size: 100%;
		max-inline-size: calc(var(--measure, 42.5rem) + 6.75rem);
		margin-inline: auto;
	}
	footer {
		position: var(--foot-position, sticky);
		inset-block-end: 0;
		z-index: 2;
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0.25rem 1.5rem;
		padding: 0.625rem var(--editor-pad);
		border-block-start: 1px solid var(--line);
		color: var(--ink-soft);
		font-size: var(--fs--2);
		background: var(--paper-hi);
	}
	kbd {
		font-family: var(--f-mono);
	}
	.num {
		font-variant-numeric: tabular-nums;
	}
	@media (width < 48rem) {
		.editor {
			--tools-h: 3.75rem;
		}
		.tip {
			display: none;
		}
	}
</style>
