import type { Plan, Position } from '../model.ts';
import { type PreparedParagraph, stretchSlots } from '../planner.ts';

// 连接符只放在 CSS 生成内容里。两字同属一个塑形串才能触发部分环境的 fwid。
export function pairedGlyph(char: string) {
	return `${char}\u2060`;
}

// 把软断点的空格撑到行尾，折行后仍会被收掉。浮动盒旁若超宽，浏览器可能把整行
// 移到盒下方，故在余量内留出与字宽探针相同的取整误差。
export function cutSpacing(slack: number, besideFloat = false) {
	return `${besideFloat ? Math.max(0, slack - 0.25) : Math.ceil(slack) + 1}px`;
}

interface Edit extends Position {
	stop: number;
	left: number;
	right: number;
	full?: number;
	stretch?: number;
	cut?: 'soft' | 'forced';
	spacing?: string;
}

export function edits(
	plan: Plan,
	spaceCut: boolean,
	floatLines: number,
	manual?: PreparedParagraph,
) {
	const changes = new Map<string, Edit>();
	const keyOf = ({ fragment, offset }: Position) => `${fragment}:${offset}`;
	const at = (start: Position, stop = 0) => {
		const key = keyOf(start);
		let edit = changes.get(key);
		if (!edit) {
			edit = { ...start, left: 0, right: 0, stop };
			changes.set(key, edit);
		}
		edit.stop = Math.max(edit.stop, stop);
		return edit;
	};
	// 补距落在字素的最后一片，避开跨文本节点的组合字。其余调整从原位置开始。
	function range(start: Position, end: Position, insert: boolean) {
		const last = end.offset ? end.fragment : end.fragment - 1;
		const anchor = insert && last > start.fragment ? { fragment: last, offset: 0 } : start;
		const piece = plan.fragments[anchor.fragment];
		if (piece?.kind !== 'text') return;
		return { anchor, stop: end.fragment === anchor.fragment ? end.offset : piece.text.length };
	}
	for (const [index, line] of plan.lines.entries()) {
		if (line.break === 'soft' || line.break === 'forced') {
			const edit = at(line.end);
			edit.cut = line.break;
			if (spaceCut && line.break === 'soft')
				edit.spacing = cutSpacing(line.slack, index < floatLines);
		}
		for (const { start, end, kind, side, delta } of line.adjustments) {
			const target = range(start, end, kind === 'insert');
			if (!target) return;
			const edit = at(target.anchor, target.stop);
			if (kind === 'full-width') edit.full = delta;
			else edit[side] += delta;
		}
	}
	if (manual) {
		let run: Edit | undefined;
		for (const { start, end, gap } of stretchSlots(manual, plan)) {
			const target = range(start, end, true);
			if (!target) return;
			const { anchor, stop } = target;
			const plain = !changes.has(keyOf(anchor));
			// 相邻的等距文字只包一层，不能越过已有的断点、挤压或字形调整。
			if (
				run &&
				run.fragment === anchor.fragment &&
				run.stop === anchor.offset &&
				run.stretch === gap &&
				plain
			) {
				run.stop = stop;
				continue;
			}
			const edit = at(anchor, stop);
			edit.stretch = gap;
			run = plain ? edit : undefined;
		}
	}
	return [...changes.values()].sort(
		(first, second) => second.fragment - first.fragment || second.offset - first.offset,
	);
}

export function write(
	element: HTMLElement,
	plan: Plan,
	nodes: ChildNode[],
	changes: Edit[],
	generation: string,
	paired?: ReadonlySet<number>,
	manual = false,
) {
	const undo: (() => void)[] = [];
	const classes = element.getAttribute('class');
	element.classList.add('bt-set');
	if (manual) element.classList.add('bt-manual');
	element.dataset.bt = generation;
	function split(node: Text, offset: number) {
		const tail = node.splitText(offset);
		undo.push(() => {
			node.appendData(tail.data);
			tail.remove();
		});
		return tail;
	}
	for (const { fragment, offset, stop, left, right, full, stretch, cut, spacing } of changes) {
		const node = nodes[fragment];
		const piece = plan.fragments[fragment];
		if (!node) continue;
		if (stop && node instanceof Text && piece?.kind === 'text') {
			if (stop < node.length) split(node, stop);
			const span = element.ownerDocument.createElement('span');
			span.className = 'bt-adjust';
			if (stretch) span.style.setProperty('--bt-stretch', `${stretch}px`);
			if (full !== undefined) {
				span.classList.add('bt-full');
				if (paired?.has(fragment)) {
					span.dataset.btGlyph = pairedGlyph(piece.text.slice(offset, stop));
					span.style.setProperty('--bt-advance', `${full}px`);
				}
			}
			if (left === -piece.size / 2) span.classList.add('bt-start');
			else if (left) span.style.setProperty('--bt-left', `${left}px`);
			if (right === -piece.size / 2) span.classList.add('bt-end');
			else if (right) span.style.setProperty('--bt-gap', `${right}px`);
			const text = split(node, offset);
			span.append(text);
			node.after(span);
			undo.push(() => span.remove());
		}
		if (cut) {
			const marker = element.ownerDocument.createElement('span');
			marker.className = cut === 'soft' ? 'bt-cut' : 'bt-break';
			if (spacing) marker.style.wordSpacing = spacing;
			if (offset && node instanceof Text) {
				if (offset < node.length) split(node, offset);
				node.after(marker);
			} else node.before(marker);
			undo.push(() => marker.remove());
		}
	}
	return () => {
		for (const restore of undo.reverse()) restore();
		element.classList.remove('bt-set');
		if (manual) element.classList.remove('bt-manual');
		if (classes === null && !element.className) element.removeAttribute('class');
		else if (classes !== null && classes.trim().split(/\s+/u).join(' ') === element.className)
			element.className = classes;
		delete element.dataset.bt;
	};
}
