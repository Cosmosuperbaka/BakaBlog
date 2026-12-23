import type { LintIssue } from '@bakablog/contract';
import type { MediaInfo, PostCard } from '@bakablog/markdown/render';
import type { SlashItem } from './slash.ts';

export type { LintIssue, MediaInfo, PostCard };

/** 从媒体库挑出来或刚传上去的图片：写进正文的路径与替代文字。 */
export interface PickedImage {
	path: string;
	alt?: string;
}

export type EditorMode = 'visual' | 'source';

/** 工具栏与快捷键共用的动作名，两种模式各自实现。 */
export type Command =
	| 'paragraph'
	| 'h2'
	| 'h3'
	| 'h4'
	| 'bold'
	| 'italic'
	| 'strike'
	| 'code'
	| 'link'
	| 'ul'
	| 'ol'
	| 'task'
	| 'quote'
	| 'codeBlock'
	| 'table'
	| 'callout'
	| 'math'
	| 'rule'
	| 'undo'
	| 'redo';

export type BlockStyle = 'paragraph' | 'h2' | 'h3' | 'h4' | 'other';

/** 光标所在处的格式，工具栏据此亮起。 */
export interface Active {
	block: BlockStyle;
	on: ReadonlySet<Command>;
}

export interface Coords {
	left: number;
	top: number;
	bottom: number;
}

/** 斜杠菜单开着：已经打出的筛选词，与斜杠此刻在窗口里的位置（不在眼前时是 null）。 */
export interface SlashState {
	query: string;
	at(): Coords | null;
}

export interface LinkRequest {
	href: string;
	/** 没有选中文字时要连文字一起填。 */
	needsText: boolean;
	/** 要加链接的字此刻在窗口里的位置；已经不在正文里时是 null。 */
	at(): Coords | null;
	/** href 为空串表示去掉链接。 */
	apply(href: string, text: string): void;
	/** 链接框收起了，正文里不再标着这几个字。 */
	done(): void;
}

/** 编辑面交给外层的事。外层取的是调用时的最新值，属性变化后不必重建编辑面。 */
export interface SurfaceHost {
	/** 写在可编辑元素上：字段名供表单报错定位，标签给读屏。 */
	attributes: Record<string, string>;
	placeholder: string;
	change(text: string): void;
	cursor(line: number, active: Active): void;
	slash(state: SlashState | null): void;
	slashMove(delta: number): void;
	slashAccept(): void;
	link(request: LinkRequest): void;
	/** 在新标签里打开正文里的链接。 */
	open(href: string): void;
	preview(): void;
	upload(file: File): Promise<PickedImage>;
	notify(message: string): void;
	context(): { media?: ReadonlyMap<string, MediaInfo>; posts?: ReadonlyMap<string, PostCard> };
}

/** 两种模式的编辑面实现同一套接口，工具栏、插入菜单与目录都只认它。 */
export interface Surface {
	run(command: Command): void;
	insertImage(image: PickedImage): void;
	/** 从电脑里选的图：在光标处放占位，传完换成图片。 */
	uploadImages(files: readonly File[]): void;
	/** 用菜单里选中的写法换掉已经打出的斜杠与筛选词；item 为 null 时只删掉它们。 */
	pickSlash(item: SlashItem | null): void;
	closeSlash(): void;
	/** 额外写在可编辑元素上的属性，每次整套换掉。 */
	describe(attributes: Record<string, string>): void;
	/** 光标移到正文第 line 行，并带到眼前。 */
	reveal(line: number): void;
	/** 外面换了正文（恢复历史版本、处理冲突）：整篇替换。 */
	set(text: string): void;
	setIssues(issues: readonly LintIssue[]): void;
	focus(): void;
	destroy(): void;
}
