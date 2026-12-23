import { destination, escapeText } from './escape.ts';
import type { PickedImage } from './types.ts';

/** 正在上传的图片在正文里的占位，两种编辑面共用；画法各自负责。 */
export interface Pending {
	id: number;
	pos: number;
	name: string;
}

/**
 * 占位跟着改动移动。完成第 id 张时它的图片写法插在占位处：排在它前面的占位留在插入点之前，
 * 排在后面的挪到之后，所以先传完的图不会插到前一张的前面。
 */
export function mapPending(
	list: readonly Pending[],
	changes: { mapPos(pos: number, side: -1 | 1): number },
	finishing: number | null,
): Pending[] {
	return list
		.filter((p) => p.id !== finishing)
		.map((p) => ({
			...p,
			pos: changes.mapPos(p.pos, finishing !== null && p.id < finishing ? -1 : 1),
		}));
}

/** 没有替代文字时取文件名。 */
export const altText = (image: PickedImage, fileName: string) =>
	image.alt ?? fileName.replace(/\.[^.]+$/, '');

export const imageMarkdown = (image: PickedImage, fileName: string) =>
	`![${escapeText(altText(image, fileName), { inBrackets: true })}](${destination(image.path)})`;

/**
 * 把图片、表格这样独占几行的写法插在 pos 处时，前后要补的换行：自成一段，前后各空一行，
 * 免得和相邻的段落连成一段。文首、文末不补。
 */
export function placeBlock(doc: string, pos: number, markdown: string): string {
	const before = doc.slice(Math.max(0, pos - 2), pos);
	const after = doc.slice(pos, pos + 2);
	const lead =
		pos === 0 || before === '\n\n' || (pos === 1 && before === '\n')
			? ''
			: before.endsWith('\n')
				? '\n'
				: '\n\n';
	const trail =
		pos === doc.length || after === '\n\n' || (after === '\n' && pos + 1 === doc.length)
			? ''
			: after.startsWith('\n')
				? '\n'
				: '\n\n';
	return lead + markdown + trail;
}
