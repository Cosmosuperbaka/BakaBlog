import { ChangeSet } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { imageMarkdown, mapPending, placeImage } from './upload';

/** 模拟两张图都放在 at 处、先后传完，返回最终正文。 */
function finishInOrder(doc: string, at: number, order: readonly number[]) {
	let text = doc;
	let pending = [
		{ id: 1, pos: at, name: 'a' },
		{ id: 2, pos: at, name: 'b' },
	];
	for (const id of order) {
		const item = pending.find((p) => p.id === id);
		if (!item) throw new Error('占位丢了');
		const insert = placeImage(text, item.pos, `![${item.name}](/${item.name}.png)`);
		const changes = ChangeSet.of({ from: item.pos, insert }, text.length);
		text = text.slice(0, item.pos) + insert + text.slice(item.pos);
		pending = mapPending(pending, changes, id);
	}
	return text;
}

describe('图片落下的位置', () => {
	it('自成一段，和前后的段落各空一行', () => {
		expect(placeImage('甲\n乙', 2, 'IMG')).toBe('\nIMG\n\n');
		expect(placeImage('甲\n\n乙', 3, 'IMG')).toBe('IMG\n\n');
		expect(placeImage('甲', 1, 'IMG')).toBe('\n\nIMG');
	});

	it('文首、文末不补多余的换行', () => {
		expect(placeImage('', 0, 'IMG')).toBe('IMG');
		expect(placeImage('甲', 0, 'IMG')).toBe('IMG\n\n');
		expect(placeImage('甲\n', 2, 'IMG')).toBe('\nIMG');
	});

	it('同时传的两张保持放入时的顺序，不论哪张先传完', () => {
		const doc = '甲\n\n乙';
		const expected = '甲\n\n![a](/a.png)\n\n![b](/b.png)\n\n乙';
		expect(finishInOrder(doc, 3, [1, 2])).toBe(expected);
		expect(finishInOrder(doc, 3, [2, 1])).toBe(expected);
	});
});

describe('占位跟着改动移动', () => {
	it('前面插字时一起后移，完成的那个移除', () => {
		const changes = ChangeSet.of({ from: 0, insert: '前缀' }, 10);
		const next = mapPending(
			[
				{ id: 1, pos: 4, name: 'a' },
				{ id: 2, pos: 6, name: 'b' },
			],
			changes,
			1,
		);
		expect(next).toEqual([{ id: 2, pos: 8, name: 'b' }]);
	});
});

describe('图片写法', () => {
	it('替代文字默认取文件名，方括号转义', () => {
		expect(imageMarkdown({ path: '/media/a.png' }, '冬至[一].png')).toBe(
			'![冬至\\[一\\]](/media/a.png)',
		);
	});

	it('路径里的空格与圆括号转成百分号形式', () => {
		expect(imageMarkdown({ path: '/media/a (1).png', alt: '窗' }, 'x.png')).toBe(
			'![窗](/media/a%20%281%29.png)',
		);
	});
});
