import { flushSync } from 'svelte';
import { ms } from './ui/motion.ts';

/** 滑过去；减弱动效时直接到。 */
export function bringIntoView(node: Element | null | undefined, block: ScrollLogicalPosition) {
	node?.scrollIntoView({ block, behavior: ms('--t-3') ? 'smooth' : 'instant' });
}

/**
 * 把同名控件里排在最前面的一个滚进视野并聚焦。控件的 name 写成接口的字段路径。
 * 控件收在抽屉里时，抽屉听到 reveal 先打开，焦点才落得进去。页面上没有这些控件时返回 false。
 */
export function locateField(...fields: string[]) {
	const [first] = fields
		.flatMap((field) => [...document.getElementsByName(field)])
		.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
	if (!first) return false;
	first.dispatchEvent(new Event('reveal', { bubbles: true }));
	flushSync();
	bringIntoView(first, 'center');
	first.focus({ preventScroll: true });
	return true;
}
