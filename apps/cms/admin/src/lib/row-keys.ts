/**
 * 给没有编号的列表（分类、作者链接）配一份键：字可以改、整份可以在保存后换新，
 * 条目还是原来那一条，挪动与增删时界面才分得清谁是谁。先动键，再动列表本身。
 */
export function rowKeys() {
	const keys: number[] = [];
	let next = 0;
	const fill = (length: number) => {
		while (keys.length < length) keys.push(next++);
	};
	return {
		at(index: number) {
			fill(index + 1);
			return keys[index];
		},
		move(from: number, to: number) {
			fill(Math.max(from, to) + 1);
			keys.splice(to, 0, ...keys.splice(from, 1));
		},
		remove(index: number) {
			fill(index + 1);
			keys.splice(index, 1);
		},
	};
}
