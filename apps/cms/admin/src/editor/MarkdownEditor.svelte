<script lang="ts">
import { measureText } from '@bakablog/markdown/stats';
import { openSearchPanel } from '@codemirror/search';
import { EditorSelection, EditorState } from '@codemirror/state';
import { placeholder as cmPlaceholder, EditorView } from '@codemirror/view';
import { onDestroy, untrack } from 'svelte';
import { insertTemplate, nextFootnote } from './cm/commands.ts';
import { issueLine, setIssues, sortIssues } from './cm/issues.ts';
import { createExtensions, type EditorHooks, formatCommands, placeholderSlot } from './cm/setup.ts';
import { closeSlash, type SlashState } from './cm/slash-trigger.ts';
import { imageMarkdown, placeImage, startUploads } from './cm/upload.ts';
import { currentSection, type OutlineItem, outline } from './outline.ts';
import Aside from './parts/Aside.svelte';
import HelpDialog from './parts/HelpDialog.svelte';
import {
	Bold,
	Code,
	Columns2,
	Eye,
	Heading2,
	Heading3,
	Highlighter,
	Image,
	ImagePlus,
	Italic,
	Keyboard,
	Link,
	List,
	ListOrdered,
	ListTodo,
	ListTree,
	Maximize2,
	Minimize2,
	PenLine,
	Plus,
	Redo2,
	Search,
	SeparatorHorizontal,
	Sigma,
	SquareCode,
	Strikethrough,
	Superscript,
	Table,
	TextQuote,
	Undo2,
	X,
} from './parts/icons.ts';
import Preview from './parts/Preview.svelte';
import SlashMenu from './parts/SlashMenu.svelte';
import StatusBar from './parts/StatusBar.svelte';
import Toolbar, { type ToolEntry } from './parts/Toolbar.svelte';
import { type AsidePanel, type Layout, readPrefs, writePrefs } from './prefs.ts';
import { ScrollSync } from './preview/scroll-sync.ts';
import { keys } from './shortcuts.ts';
import { filterSlash, type SlashItem, slashItems } from './slash.ts';
import type { MarkdownEditorProps, PickedImage } from './types.ts';

let {
	value = $bindable(),
	channel = 'life',
	variant = 'full',
	placeholder = '',
	issues = [],
	saveState,
	media,
	posts,
	upload,
	pickMedia,
	onsave,
	onpreview,
}: MarkdownEditorProps = $props();

// 变体决定编辑区装哪些扩展（行号、检查标记），只在创建时读一次。
const compact = untrack(() => variant === 'compact');
const prefs = readPrefs();

let layout = $state<Layout>(prefs.layout);
let aside = $state<AsidePanel | null>(prefs.aside);
let focusMode = $state(false);
let helpOpen = $state(false);
let width = $state(1200);
let mobileView = $state<'write' | 'preview'>('write');
let drawer = $state(false);

/** 窄到放不下两栏时只留一栏，在写与预览之间切换。 */
const narrow = $derived(width < 760);
/** 侧栏能和正文并排的宽度；不够时浮在正文上面。 */
const asideInline = $derived(width >= 1080);

const shown = $derived.by(() => {
	if (compact || focusMode) return { editor: true, preview: false };
	if (narrow) return { editor: mobileView === 'write', preview: mobileView === 'preview' };
	return { editor: layout !== 'preview', preview: layout !== 'write' };
});
const asideShown = $derived(!compact && !focusMode && (asideInline ? aside !== null : drawer));

let root: HTMLDivElement | undefined = $state();
let editorHost: HTMLDivElement | undefined = $state();
let previewScroller: HTMLDivElement | undefined = $state();
let previewArticle: HTMLElement | null = $state(null);
let fileInput: HTMLInputElement | undefined = $state();
let view: EditorView | null = $state(null);
/** 最近一次由编辑区写回 value 的文字，用来分辨外部改动。 */
let emitted = untrack(() => value);

let stats = $state({ words: 0, readingMinutes: 1 });
let cursor = $state({ line: 1, column: 1, selected: 0 });
let items = $state<OutlineItem[]>([]);
let revision = $state(0);
let notices = $state<{ id: number; text: string; tone: 'error' | 'info' }[]>([]);
let noticeSeq = 0;

let slash = $state<{
	state: SlashState;
	coords: { left: number; top: number; bottom: number };
} | null>(null);
let slashIndex = $state(0);
const available = $derived(
	slashItems.filter((item) =>
		item.action === 'upload' ? !!upload : item.action === 'pick-media' ? !!pickMedia : true,
	),
);
const filtered = $derived(slash ? filterSlash(available, slash.state.query) : []);

const section = $derived(currentSection(items, cursor.line));
const counts = $derived({
	error: issues.filter((i) => i.level === 'error').length,
	warning: issues.filter((i) => i.level === 'warning').length,
	hint: issues.filter((i) => i.level === 'hint').length,
});
const issueRows = $derived.by(() => {
	void revision;
	const state = view?.state;
	const indexed = issues.map((issue, index) => ({
		issue,
		index,
		line: state ? issueLine(state, index) : issue.line,
	}));
	const order = sortIssues(issues);
	return order.map((issue) => indexed.find((x) => x.issue === issue) as (typeof indexed)[number]);
});

function notify(text: string, tone: 'error' | 'info' = 'info') {
	const id = ++noticeSeq;
	notices = [...notices, { id, text, tone }];
	setTimeout(() => dismiss(id), tone === 'error' ? 9000 : 5000);
}
function dismiss(id: number) {
	notices = notices.filter((n) => n.id !== id);
}

/* ── 统计与大纲：停顿一下再算，长文里每个字都算一遍不划算 ── */
let statsTimer: ReturnType<typeof setTimeout> | undefined;
function refreshStats(now = false) {
	clearTimeout(statsTimer);
	const run = () => {
		if (!view) return;
		const text = view.state.doc.toString();
		const measured = measureText(text);
		stats = { words: measured.words, readingMinutes: measured.readingMinutes };
		if (!compact) items = outline(text);
		revision++;
	};
	if (now) run();
	else statsTimer = setTimeout(run, 160);
}

let selectionTimer: ReturnType<typeof setTimeout> | undefined;
function refreshCursor(v: EditorView) {
	const main = v.state.selection.main;
	const line = v.state.doc.lineAt(main.head);
	cursor = { line: line.number, column: main.head - line.from + 1, selected: cursor.selected };
	clearTimeout(selectionTimer);
	if (main.empty) cursor.selected = 0;
	else
		selectionTimer = setTimeout(() => {
			const s = v.state.selection.main;
			cursor.selected = s.empty ? 0 : measureText(v.state.sliceDoc(s.from, s.to)).words;
		}, 120);
}

/* ── 编辑区 ─────────────────────────────────────────── */
const hooks: EditorHooks = {
	compact,
	change(v, docChanged) {
		if (docChanged) {
			emitted = v.state.doc.toString();
			value = emitted;
			refreshStats();
		}
		refreshCursor(v);
	},
	save: () => onsave?.(),
	togglePreview,
	toggleFocus: () => {
		if (!compact) focusMode = !focusMode;
	},
	openHelp: () => {
		helpOpen = true;
	},
	issueClick: () => openAside('issues'),
	upload: () => upload,
	notify,
	slash: {
		change(state, coords) {
			if (!state || !coords) {
				slash = null;
				return;
			}
			if (!slash || slash.state.query !== state.query) slashIndex = 0;
			slash = { state, coords };
		},
		move(delta) {
			const n = filtered.length;
			if (n) slashIndex = (slashIndex + delta + n) % n;
		},
		accept() {
			const item = filtered[slashIndex];
			if (item) pickSlash(item);
			else view?.dispatch({ effects: closeSlash.of(null) });
		},
	},
};

$effect(() => {
	if (!editorHost) return;
	const v = new EditorView({
		parent: editorHost,
		state: EditorState.create({
			doc: untrack(() => value),
			extensions: createExtensions(
				hooks,
				untrack(() => placeholder),
			),
		}),
	});
	view = v;
	untrack(() => {
		refreshStats(true);
		refreshCursor(v);
	});
	return () => {
		v.destroy();
		view = null;
	};
});

// 页面换了正文（比如恢复历史版本）：整篇替换，光标尽量留在原处。
$effect(() => {
	const next = value;
	const v = untrack(() => view);
	if (!v || next === emitted) return;
	emitted = next;
	const head = Math.min(v.state.selection.main.head, next.length);
	v.dispatch({
		changes: { from: 0, to: v.state.doc.length, insert: next },
		selection: EditorSelection.cursor(head),
	});
});

$effect(() => {
	const hint = placeholder;
	untrack(() => view)?.dispatch({ effects: placeholderSlot.reconfigure(cmPlaceholder(hint)) });
});

$effect(() => {
	const list = issues;
	const v = view;
	if (v && !compact) {
		v.dispatch({ effects: setIssues.of(list) });
		untrack(() => revision++);
	}
});

/* ── 布局 ───────────────────────────────────────────── */
$effect(() => {
	writePrefs({ layout, aside });
});

$effect(() => {
	if (!root) return;
	const observer = new ResizeObserver(([entry]) => {
		if (entry) width = entry.contentRect.width;
	});
	observer.observe(root);
	return () => observer.disconnect();
});

function togglePreview() {
	if (compact) return;
	if (focusMode) focusMode = false;
	if (narrow) mobileView = mobileView === 'write' ? 'preview' : 'write';
	else layout = layout === 'write' ? 'split' : 'write';
}

function setLayout(next: Layout) {
	layout = next;
	if (next !== 'preview') view?.focus();
}

function openAside(panel: AsidePanel) {
	if (asideInline) aside = panel;
	else {
		aside = panel;
		drawer = true;
	}
}
function toggleAside() {
	if (asideInline) aside = aside ? null : 'outline';
	else {
		drawer = !drawer;
		aside ??= 'outline';
	}
}

/* ── 滚动同步 ───────────────────────────────────────── */
let sync: ScrollSync | null = null;
$effect(() => {
	const v = view;
	const scroller = previewScroller;
	if (!v || !scroller || !shown.editor || !shown.preview) return;
	const s = new ScrollSync(v, scroller, () => previewArticle);
	sync = s;
	requestAnimationFrame(() => s.align());
	return () => {
		s.destroy();
		if (sync === s) sync = null;
	};
});

/** 把第 line 行带到眼前：编辑区在时移光标过去，只有预览时滚预览。 */
function reveal(line: number) {
	const v = view;
	if (!v) return;
	const target = v.state.doc.line(Math.max(1, Math.min(line, v.state.doc.lines)));
	if (shown.editor) {
		v.dispatch({
			selection: EditorSelection.cursor(target.from),
			effects: EditorView.scrollIntoView(target.from, { y: 'start', yMargin: 48 }),
		});
		v.focus();
	} else if (previewScroller && previewArticle) {
		let best: HTMLElement | null = null;
		for (const el of previewArticle.querySelectorAll<HTMLElement>('[data-line]')) {
			if (Number(el.dataset.line) <= line) best = el;
			else break;
		}
		if (best) {
			const top =
				best.getBoundingClientRect().top -
				previewScroller.getBoundingClientRect().top +
				previewScroller.scrollTop;
			previewScroller.scrollTo({ top: Math.max(0, top - 24), behavior: 'smooth' });
		}
	}
	if (!asideInline) drawer = false;
}

/* ── 插入 ───────────────────────────────────────────── */
function command(fn: (v: EditorView) => boolean) {
	return () => {
		if (!view) return;
		fn(view);
		view.focus();
	};
}

function insertPicked(picked: PickedImage, at?: number) {
	const v = view;
	if (!v) return;
	const pos = at ?? v.state.selection.main.from;
	const end = at ?? v.state.selection.main.to;
	const alt = picked.alt ?? '';
	const md = imageMarkdown({ path: picked.path, alt }, '');
	const doc = v.state.doc.toString();
	const text = placeImage(doc.slice(0, pos) + doc.slice(end), pos, md);
	const altFrom = pos + text.indexOf('![') + 2;
	v.dispatch({
		changes: { from: pos, to: end, insert: text },
		selection: alt ? EditorSelection.cursor(pos + text.length) : EditorSelection.cursor(altFrom),
		scrollIntoView: true,
		userEvent: 'input',
	});
	v.focus();
	if (!alt) notify('图片已插入，记得在方括号里写上替代文字。');
}

async function chooseFromLibrary(at?: number) {
	if (!pickMedia) return;
	try {
		const picked = await pickMedia();
		if (picked) insertPicked(picked, at);
		else view?.focus();
	} catch (error) {
		notify(`媒体库没能打开：${error instanceof Error ? error.message : String(error)}`, 'error');
	}
}

let uploadAt: number | null = null;
function chooseFiles(at?: number) {
	if (!upload || !fileInput) return;
	uploadAt = at ?? view?.state.selection.main.head ?? 0;
	fileInput.click();
}
function onFiles(event: Event) {
	const input = event.currentTarget as HTMLInputElement;
	const files = [...(input.files ?? [])].filter((f) => f.type.startsWith('image/'));
	input.value = '';
	if (!view || !upload || !files.length) return;
	startUploads(
		view,
		files,
		Math.min(uploadAt ?? 0, view.state.doc.length),
		upload,
		(name, reason) => notify(`${name} 没有传上去：${reason}`, 'error'),
	);
	view.focus();
}

function pickSlash(item: SlashItem) {
	const v = view;
	const current = slash;
	if (!v || !current) return;
	const range = { from: current.state.from, to: v.state.selection.main.head };
	slash = null;
	if (item.action) {
		v.dispatch({ changes: range, effects: closeSlash.of(null), userEvent: 'delete' });
		if (item.action === 'upload') chooseFiles(range.from);
		else void chooseFromLibrary(range.from);
		return;
	}
	const template =
		item.id === 'footnote'
			? item.template.replace('^n', `^${nextFootnote(v.state.doc.toString())}`)
			: item.template;
	const spec = insertTemplate(v.state, template, { block: item.block ?? false, replace: range });
	v.dispatch({ ...spec, effects: closeSlash.of(null) });
	v.focus();
}

/** 工具栏的「更多写法」：在光标处开一个空行并打开斜杠菜单。 */
function openSlash() {
	const v = view;
	if (!v) return;
	const head = v.state.selection.main.head;
	const line = v.state.doc.lineAt(head);
	const blank = line.text.trim() === '';
	const insert = blank ? '/' : '\n\n/';
	const at = blank ? line.from + line.text.length : line.to;
	v.dispatch({
		changes: { from: at, insert },
		selection: EditorSelection.cursor(at + insert.length),
		scrollIntoView: true,
		userEvent: 'input.type',
	});
	v.focus();
}

function onRootKey(event: KeyboardEvent) {
	if (event.key === 'Escape' && !event.defaultPrevented) {
		if (drawer && !asideInline) drawer = false;
		else if (focusMode) focusMode = false;
	}
}

onDestroy(() => {
	clearTimeout(statsTimer);
	clearTimeout(selectionTimer);
});

/* ── 工具栏 ─────────────────────────────────────────── */
const imageTools = $derived.by((): ToolEntry[] => {
	const out: ToolEntry[] = [];
	if (pickMedia)
		out.push({
			id: 'library',
			label: '从媒体库选图',
			icon: Image,
			run: () => void chooseFromLibrary(),
		});
	if (upload)
		out.push({ id: 'upload', label: '上传图片', icon: ImagePlus, run: () => chooseFiles() });
	if (!pickMedia && !upload)
		out.push({
			id: 'image',
			label: '图片',
			icon: Image,
			run: () => {
				if (view) view.dispatch(insertTemplate(view.state, '![⟨替代文字⟩](/media/ "图注")'));
				view?.focus();
			},
		});
	return out;
});

const toolEntries = $derived.by((): ToolEntry[] => {
	const f = formatCommands;
	const inline: ToolEntry[] = [
		{ id: 'bold', label: '着重', icon: Bold, key: keys.bold, run: command(f.bold) },
		{ id: 'italic', label: '强调', icon: Italic, key: keys.italic, run: command(f.italic) },
		{
			id: 'strike',
			secondary: true,
			label: '删除线',
			icon: Strikethrough,
			key: keys.strike,
			run: command(f.strike),
		},
		{
			id: 'mark',
			secondary: true,
			label: '高亮',
			icon: Highlighter,
			key: keys.mark,
			run: command(f.mark),
		},
		{
			id: 'code',
			secondary: true,
			label: '行内代码',
			icon: Code,
			key: keys.code,
			run: command(f.code),
		},
		{ id: 'link', label: '链接', icon: Link, key: keys.link, run: command(f.link) },
	];
	if (compact)
		return [
			...inline.filter(
				(e) => typeof e === 'object' && ['bold', 'italic', 'strike', 'link'].includes(e.id),
			),
			'sep',
			{ id: 'ul', label: '无序列表', icon: List, key: keys.ul, run: command(f.ul) },
			{ id: 'quote', label: '引用', icon: TextQuote, key: keys.quote, run: command(f.quote) },
			...imageTools,
		];
	const preview: ToolEntry[] = narrow
		? [
				{
					id: 'view',
					label: mobileView === 'write' ? '看预览' : '回去写',
					text: mobileView === 'write' ? '预览' : '写作',
					icon: mobileView === 'write' ? Eye : PenLine,
					key: keys.preview,
					run: togglePreview,
				},
			]
		: [
				{
					id: 'write',
					label: '只写',
					icon: PenLine,
					key: keys.preview,
					pressed: layout === 'write',
					run: () => setLayout('write'),
				},
				{
					id: 'split',
					label: '分栏预览',
					icon: Columns2,
					pressed: layout === 'split',
					run: () => setLayout('split'),
				},
				{
					id: 'preview',
					label: '只看预览',
					icon: Eye,
					pressed: layout === 'preview',
					run: () => setLayout('preview'),
				},
			];
	return [
		{ id: 'undo', label: '撤销', icon: Undo2, key: keys.undo, run: command(f.undo) },
		{ id: 'redo', label: '重做', icon: Redo2, key: keys.redo, run: command(f.redo) },
		'sep',
		...inline,
		'sep',
		{ id: 'h2', label: '二级标题', icon: Heading2, key: keys.h2, run: command(f.h2) },
		{
			id: 'h3',
			secondary: true,
			label: '三级标题',
			icon: Heading3,
			key: keys.h3,
			run: command(f.h3),
		},
		{ id: 'quote', label: '引用', icon: TextQuote, key: keys.quote, run: command(f.quote) },
		{ id: 'ul', label: '无序列表', icon: List, key: keys.ul, run: command(f.ul) },
		{
			id: 'ol',
			secondary: true,
			label: '有序列表',
			icon: ListOrdered,
			key: keys.ol,
			run: command(f.ol),
		},
		{
			id: 'task',
			secondary: true,
			label: '任务列表',
			icon: ListTodo,
			key: keys.task,
			run: command(f.task),
		},
		'sep',
		{
			id: 'codeblock',
			secondary: true,
			label: '代码块',
			icon: SquareCode,
			key: keys.codeBlock,
			run: command(f.codeBlock),
		},
		{ id: 'table', secondary: true, label: '表格', icon: Table, run: command(f.table) },
		{ id: 'math', secondary: true, label: '公式', icon: Sigma, run: command(f.math) },
		{
			id: 'footnote',
			secondary: true,
			label: '脚注',
			icon: Superscript,
			key: keys.footnote,
			run: command(f.footnote),
		},
		{ id: 'hr', secondary: true, label: '分隔线', icon: SeparatorHorizontal, run: command(f.hr) },
		...imageTools,
		{ id: 'more', label: '更多写法', icon: Plus, key: '/', run: openSlash },
		'spring',
		...preview,
		'sep',
		{ id: 'aside', label: '大纲与检查', icon: ListTree, pressed: asideShown, run: toggleAside },
		{ id: 'find', label: '查找替换', icon: Search, key: keys.find, run: command(openSearchPanel) },
		{
			id: 'help',
			secondary: true,
			label: '快捷键与写法',
			icon: Keyboard,
			key: keys.help,
			run: () => (helpOpen = true),
		},
		{
			id: 'focus',
			secondary: true,
			label: '专注模式',
			icon: Maximize2,
			key: keys.focus,
			run: () => (focusMode = true),
		},
	];
});
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	class="editor"
	class:compact
	class:focus={focusMode}
	class:narrow
	data-channel={channel}
	bind:this={root}
	onkeydown={onRootKey}
>
	{#if !focusMode}
		<div class="bar">
			<Toolbar entries={toolEntries} label="格式与插入" />
		</div>
	{:else}
		<button type="button" class="exit-focus" onclick={() => (focusMode = false)}>
			<Minimize2 size={15} strokeWidth={1.7} aria-hidden="true" />
			退出专注<kbd>Esc</kbd>
		</button>
	{/if}

	<div class="body" class:with-aside={asideShown && asideInline} class:split={shown.editor && shown.preview}>
		{#if asideShown}
			<div class="aside-wrap" class:floating={!asideInline}>
				<Aside
					panel={aside ?? 'outline'}
					outline={items}
					current={section}
					issues={issueRows}
					onpanel={(p) => (aside = p)}
					onclose={() => {
						if (asideInline) aside = null;
						drawer = false;
					}}
					onjump={reveal}
					onissue={(index) => {
						const line = view ? issueLine(view.state, index) : null;
						if (line !== null) reveal(line);
					}}
				/>
			</div>
			{#if !asideInline}
				<button type="button" class="scrim" aria-label="收起侧栏" tabindex="-1" onclick={() => (drawer = false)}></button>
			{/if}
		{/if}
		<div class="pane write" class:hidden={!shown.editor} bind:this={editorHost}></div>
		{#if !compact}
			<div class="pane preview" class:hidden={!shown.preview}>
				<Preview
					{value}
					{channel}
					{media}
					{posts}
					{onpreview}
					visible={shown.preview}
					bind:scroller={previewScroller}
					bind:article={previewArticle}
					onupdated={() => sync?.align()}
					onlayout={() => sync?.invalidate()}
				/>
			</div>
		{/if}
	</div>

	<StatusBar
		words={stats.words}
		minutes={stats.readingMinutes}
		selected={cursor.selected}
		line={cursor.line}
		column={cursor.column}
		saveState={saveState}
		{counts}
		compact={compact || focusMode}
		onissues={compact ? undefined : () => openAside('issues')}
	/>

	{#if notices.length}
		<div class="notices" role="status" aria-live="polite">
			{#each notices as notice (notice.id)}
				<div class="notice" data-tone={notice.tone}>
					<span>{notice.text}</span>
					<button type="button" aria-label="知道了" onclick={() => dismiss(notice.id)}>
						<X size={14} strokeWidth={1.7} aria-hidden="true" />
					</button>
				</div>
			{/each}
		</div>
	{/if}
</div>

{#if slash}
	<SlashMenu
		items={filtered}
		index={slashIndex}
		query={slash.state.query}
		coords={slash.coords}
		onpick={pickSlash}
		onhover={(i) => (slashIndex = i)}
	/>
{/if}

{#if !compact}
	<HelpDialog open={helpOpen} onclose={() => (helpOpen = false)} />
{/if}

<input bind:this={fileInput} type="file" accept="image/*" multiple hidden onchange={onFiles} />

<style>
	.editor {
		position: relative;
		display: flex;
		flex-direction: column;
		block-size: 100%;
		min-block-size: 24rem;
		overflow: hidden;
		border: 1px solid var(--line);
		border-radius: var(--r-sheet);
		background: var(--chalk);
		box-shadow: var(--shadow-sheet);
		color: var(--ink);
		font-family: var(--f-serif);
		font-weight: var(--w-serif);
	}
	.editor.compact {
		min-block-size: 12rem;
	}
	.editor.focus {
		position: fixed;
		inset: 0;
		z-index: var(--z-overlay);
		border: none;
		border-radius: 0;
		box-shadow: none;
		animation: focus-in var(--t-2) var(--ease-out);
	}
	/* 专注时只留文字：行号与检查标记都收起来，退出专注再看。 */
	.editor.focus :global(.cm-gutters) {
		display: none;
	}
	/* 手机上一行本来就只放得下十几个字，行号让给正文；检查标记留着。 */
	.editor.narrow :global(.cm-lineNumbers) {
		/* CodeMirror 的基础主题给每条槽都写了 display: flex !important。 */
		display: none !important;
	}
	.editor.narrow :global(.cm-line) {
		padding-inline-start: var(--s-1);
	}
	.bar {
		position: relative;
		flex: none;
		background: var(--chalk-hi);
		/* 金线：一粗一细两道，像裱边。 */
		border-block-end: 1px solid var(--line-strong);
		box-shadow: 0 2px 0 -1px var(--chalk-hi), 0 3px 0 -1px var(--line);
		z-index: 1;
	}
	.body {
		position: relative;
		display: flex;
		flex: 1;
		min-block-size: 0;
	}
	.pane {
		position: relative;
		flex: 1 1 0;
		min-inline-size: 0;
		min-block-size: 0;
	}
	.pane:not(.hidden) {
		animation: pane-in var(--t-2) var(--ease-out);
	}
	.hidden {
		display: none;
	}
	.write {
		--editor-measure: 36em;
	}
	.split .write {
		--editor-measure: 34em;
	}
	.preview {
		background: var(--chalk-hi);
	}
	.split .preview {
		border-inline-start: 1px solid var(--line);
	}
	.aside-wrap {
		flex: none;
		inline-size: 15rem;
		min-block-size: 0;
		border-inline-end: 1px solid var(--line);
		background: color-mix(in oklab, var(--chalk), var(--chalk-lo));
	}
	.aside-wrap.floating {
		position: absolute;
		inset: 0 auto 0 0;
		z-index: 3;
		inline-size: min(17rem, 86%);
		background: var(--chalk-hi);
		box-shadow: var(--shadow-float);
		animation: drawer-in var(--t-2) var(--ease-out);
	}
	.scrim {
		position: absolute;
		inset: 0;
		z-index: 2;
		border: none;
		background: color-mix(in oklab, var(--ink) 14%, transparent);
		cursor: default;
		animation: fade-in var(--t-2) var(--ease-out);
	}
	.write :global(.cm-editor) {
		block-size: 100%;
	}
	.compact .write :global(.cm-scroller) {
		padding-block: var(--s-4) var(--s-6);
	}
	.exit-focus {
		position: absolute;
		inset: var(--s-3) var(--s-4) auto auto;
		z-index: 2;
		display: inline-flex;
		align-items: center;
		gap: var(--s-2);
		padding: 0.25rem 0.7rem;
		border: 1px solid var(--line);
		border-radius: var(--r-round);
		background: var(--chalk-hi);
		color: var(--ink-soft);
		font: inherit;
		font-size: var(--fs--1);
		cursor: pointer;
		opacity: 0.6;
		transition:
			opacity var(--t-1),
			background-color var(--t-1),
			color var(--t-1);
	}
	.exit-focus:hover,
	.exit-focus:focus-visible {
		opacity: 1;
		color: var(--ink);
	}
	.exit-focus:active {
		background: var(--chalk-lo);
	}
	.exit-focus:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.exit-focus kbd {
		color: var(--ink-faint);
		font-family: var(--f-mono);
		font-size: var(--fs--2);
	}
	.notices {
		position: absolute;
		inset: auto var(--s-4) 2.75rem auto;
		z-index: 4;
		display: flex;
		flex-direction: column;
		align-items: stretch;
		gap: var(--s-2);
		max-inline-size: min(26rem, calc(100% - var(--s-6)));
	}
	.notice {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: var(--s-2);
		padding: var(--s-2) var(--s-2) var(--s-2) var(--s-3);
		border: 1px solid var(--line);
		border-inline-start: 3px solid var(--ultramarine);
		border-radius: var(--r-ctl);
		background: var(--chalk-hi);
		box-shadow: var(--shadow-float);
		font-size: var(--fs--1);
		line-height: 1.6;
		animation: rise-in var(--t-2) var(--ease-out);
	}
	.notice[data-tone='error'] {
		border-inline-start-color: var(--danger);
	}
	.notice button {
		flex: none;
		display: grid;
		place-items: center;
		inline-size: 1.5rem;
		block-size: 1.5rem;
		border: none;
		border-radius: var(--r-ctl);
		background: none;
		color: var(--ink-faint);
		cursor: pointer;
	}
	.notice button:hover {
		background: var(--chalk-lo);
		color: var(--ink);
	}
	.notice button:focus-visible {
		outline: 2px solid var(--focus);
	}
	@keyframes pane-in {
		from {
			opacity: 0;
		}
	}
	@keyframes drawer-in {
		from {
			translate: -1.5rem 0;
			opacity: 0;
		}
	}
	@keyframes fade-in {
		from {
			opacity: 0;
		}
	}
	@keyframes rise-in {
		from {
			opacity: 0;
			translate: 0 0.5rem;
		}
	}
	@keyframes focus-in {
		from {
			opacity: 0.6;
			scale: 0.99;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.editor,
		.pane,
		.aside-wrap,
		.notice {
			animation: none !important;
		}
	}
</style>
