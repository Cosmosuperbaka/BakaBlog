import type { Channel, LintIssue } from '@bakablog/contract';
import type { MediaInfo, PostCard } from '@bakablog/markdown/render';

export type { Channel, LintIssue, MediaInfo, PostCard };

export type SaveState = 'saved' | 'saving' | 'dirty' | 'error';
export type EditorVariant = 'full' | 'compact';

/** 上传或从媒体库挑出来的图片：写进正文的路径与替代文字。 */
export interface PickedImage {
	path: string;
	alt?: string;
}

export interface MarkdownEditorProps {
	/** 正文，可双向绑定。 */
	value: string;
	/** 预览按哪个栏目的版式显示，默认 life。 */
	channel?: Channel;
	/** full：写文章用的完整编辑器；compact：写短记用的精简版（没有分栏预览与大纲）。默认 full。 */
	variant?: EditorVariant;
	placeholder?: string;
	/** 发布前检查的结果，由页面算好传进来；编辑器在行号旁和检查面板里显示，并能点击跳到对应的行。 */
	issues?: readonly LintIssue[];
	/** 保存状态，显示在状态栏。 */
	saveState?: SaveState;
	/** 预览要用的站内数据：媒体的尺寸，与可以被引用的文章。 */
	media?: ReadonlyMap<string, MediaInfo>;
	posts?: ReadonlyMap<string, PostCard>;
	/** 上传一个文件，返回可以写进正文的路径。不给就不能粘贴或拖入图片。 */
	upload?: (file: File) => Promise<PickedImage>;
	/** 打开媒体库挑一张图，取消时返回 null。不给就不显示这个入口。 */
	pickMedia?: () => Promise<PickedImage | null>;
	/** 按下保存快捷键时调用。 */
	onsave?: () => void;
	/** 预览每次更新完成后调用，页面可以在这里对预览内容做增强。 */
	onpreview?: (root: ShadowRoot) => void;
}
