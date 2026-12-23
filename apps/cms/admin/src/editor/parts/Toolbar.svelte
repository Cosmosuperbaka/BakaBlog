<script lang="ts">
import { keyLabel, keys } from '../shortcuts.ts';
import type { Active, BlockStyle, Command } from '../types.ts';
import {
	Bold,
	Code,
	type IconComponent,
	Image,
	Info,
	Italic,
	Link,
	List,
	ListOrdered,
	Minus,
	Redo2,
	Sigma,
	SquareCode,
	Strikethrough,
	Table,
	TextQuote,
	Undo2,
} from './icons.ts';

/**
 * 编辑器顶上的工具条，两种模式共用。左右方向键在按钮之间移动，Tab 一步跨过整条。
 * 始终是一行：窗口窄些时按钮跟着收窄，手机上横向滑动。撤销放在最前面，手机上没有快捷键可用。
 */
let {
	active,
	onrun,
	onimage,
}: {
	active: Active;
	onrun: (command: Command) => void;
	onimage: () => void;
} = $props();

interface Tool {
	command: Command | 'image';
	label: string;
	icon: IconComponent;
	key?: string;
}
const history: Tool[] = [
	{ command: 'undo', label: '撤销', icon: Undo2, key: keys.undo },
	{ command: 'redo', label: '重做', icon: Redo2, key: keys.redo },
];
const groups: Tool[][] = [
	[
		{ command: 'bold', label: '加粗', icon: Bold, key: keys.bold },
		{ command: 'italic', label: '强调', icon: Italic, key: keys.italic },
		{ command: 'strike', label: '删除线', icon: Strikethrough, key: keys.strike },
		{ command: 'code', label: '行内代码', icon: Code, key: keys.code },
		{ command: 'link', label: '链接', icon: Link, key: keys.link },
	],
	[
		{ command: 'ul', label: '无序列表', icon: List, key: keys.ul },
		{ command: 'ol', label: '有序列表', icon: ListOrdered, key: keys.ol },
		{ command: 'quote', label: '引用', icon: TextQuote, key: keys.quote },
	],
	[
		{ command: 'codeBlock', label: '代码块', icon: SquareCode, key: keys.codeBlock },
		{ command: 'image', label: '图片', icon: Image },
		{ command: 'table', label: '表格', icon: Table },
		{ command: 'callout', label: '提示框', icon: Info },
		{ command: 'math', label: '公式', icon: Sigma },
		{ command: 'rule', label: '分割线', icon: Minus },
	],
];
const toggles = new Set<Tool['command']>([
	'bold',
	'italic',
	'strike',
	'code',
	'link',
	'ul',
	'ol',
	'quote',
	'codeBlock',
	'callout',
]);
const styles: { value: BlockStyle; label: string }[] = [
	{ value: 'paragraph', label: '正文' },
	{ value: 'h2', label: '标题 2' },
	{ value: 'h3', label: '标题 3' },
	{ value: 'h4', label: '标题 4' },
];

let bar: HTMLDivElement;
/** Tab 进来时落在哪一个上。 */
let current = $state('undo');

function onkeydown(event: KeyboardEvent) {
	const list = [...bar.querySelectorAll<HTMLElement>('[data-tool]')];
	const at = list.indexOf(event.target as HTMLElement);
	if (at < 0) return;
	let next: number;
	if (event.key === 'ArrowRight') next = (at + 1) % list.length;
	else if (event.key === 'ArrowLeft') next = (at - 1 + list.length) % list.length;
	else if (event.key === 'Home') next = 0;
	else if (event.key === 'End') next = list.length - 1;
	else return;
	event.preventDefault();
	list[next]?.focus();
}
const named = (tool: Tool) => (tool.key ? `${tool.label}（${keyLabel(tool.key)}）` : tool.label);
</script>

{#snippet tools(group: Tool[])}
	{#each group as tool (tool.command)}
		{@const Icon = tool.icon}
		<!-- 按下时不抢走正文的焦点与选区。 -->
		<button
			type="button"
			data-tool={tool.command}
			tabindex={current === tool.command ? 0 : -1}
			aria-label={tool.label}
			title={named(tool)}
			aria-pressed={toggles.has(tool.command) ? active.on.has(tool.command as Command) : undefined}
			onmousedown={(event) => event.preventDefault()}
			onclick={() => (tool.command === 'image' ? onimage() : onrun(tool.command))}
		>
			<Icon size={18} strokeWidth={1.7} aria-hidden="true" />
		</button>
	{/each}
{/snippet}

<div
	class="tools"
	role="toolbar"
	tabindex="-1"
	aria-label="格式"
	bind:this={bar}
	{onkeydown}
	onfocusin={(event) => (current = (event.target as HTMLElement).dataset.tool ?? current)}
>
	{@render tools(history)}
	<span class="sep" aria-hidden="true"></span>
	<select
		data-tool="style"
		aria-label="段落样式"
		tabindex={current === 'style' ? 0 : -1}
		value={active.block}
		onchange={(event) => onrun(event.currentTarget.value as Command)}
	>
		{#each styles as style (style.value)}<option value={style.value}>{style.label}</option>{/each}
		<option value="other" hidden>其他</option>
	</select>
	{#each groups as group, index (index)}
		<span class="sep" aria-hidden="true"></span>
		{@render tools(group)}
	{/each}
</div>

<style>
	.tools {
		position: sticky;
		inset-block-start: var(--tools-top, 0px);
		z-index: 3;
		display: flex;
		align-items: center;
		gap: 2px;
		padding: 0.5rem var(--editor-pad, 1rem);
		border-block-end: 1px solid var(--line);
		background: var(--paper-hi);
	}
	select,
	button {
		block-size: 2.375rem;
		border: 0;
		color: var(--ink);
		background: transparent;
		cursor: pointer;
		transition:
			color var(--t-1),
			background-color var(--t-1);
	}
	select {
		flex: none;
		padding-inline: 0.5rem;
		font-family: var(--f-bold);
		font-size: var(--fs--1);
		font-weight: 700;
	}
	select option {
		color: var(--ink);
		background: var(--paper-hi);
	}
	button {
		display: grid;
		flex: 0 1 2.375rem;
		place-items: center;
		min-inline-size: 1.75rem;
		padding: 0;
	}
	select:hover,
	button:hover {
		background: var(--paper-lo);
	}
	button[aria-pressed='true'] {
		color: var(--paper);
		background: var(--ink);
	}
	select:focus-visible,
	button:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: -2px;
	}
	.sep {
		flex: none;
		inline-size: 1px;
		block-size: 1.25rem;
		margin-inline: 0.375rem;
		background: var(--line);
	}
	@media (width < 48rem) {
		.tools {
			overflow-x: auto;
			scrollbar-width: none;
		}
		button {
			flex: none;
			inline-size: 2.75rem;
			block-size: 2.75rem;
		}
	}
</style>
