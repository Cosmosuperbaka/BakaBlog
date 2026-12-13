import type { Plan, Position } from '../model.ts';

// 把软断点的空格撑到行尾，折行后仍会被收掉。浮动盒旁若超宽，浏览器可能把整行
// 移到盒下方，故在余量内留出与字宽探针相同的取整误差。
export function cutSpacing(slack: number, besideFloat = false) {
	return `${besideFloat ? Math.max(0, slack - 0.25) : Math.ceil(slack) + 1}px`;
}

interface Edit extends Position {
	stop: number;
	left: number;
	right: number;
	full: boolean;
	cut?: 'soft' | 'forced';
	spacing?: string;
}

export function edits(plan: Plan, spaceCut: boolean, floatLines: number) {
	const changes = new Map<string, Edit>();
	const at = (start: Position, stop = 0) => {
		const key = `${start.fragment}:${start.offset}`;
		let edit = changes.get(key);
		if (!edit) {
			edit = { ...start, left: 0, right: 0, full: false, stop };
			changes.set(key, edit);
		}
		edit.stop = Math.max(edit.stop, stop);
		return edit;
	};
	for (const [index, line] of plan.lines.entries()) {
		if (line.break === 'soft' || line.break === 'forced') {
			const edit = at(line.end);
			edit.cut = line.break;
			if (spaceCut && line.break === 'soft')
				edit.spacing = cutSpacing(line.slack, index < floatLines);
		}
		for (const { start, end, kind, side, delta } of line.adjustments) {
			const last = end.offset ? end.fragment : end.fragment - 1;
			const anchor =
				kind === 'insert' && last > start.fragment ? { fragment: last, offset: 0 } : start;
			const piece = plan.fragments[anchor.fragment];
			if (piece?.kind !== 'text') return;
			const edit = at(anchor, end.fragment === anchor.fragment ? end.offset : piece.text.length);
			if (kind === 'full-width') edit.full = true;
			else edit[side] += delta;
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
) {
	const undo: (() => void)[] = [];
	const classes = element.getAttribute('class');
	element.classList.add('bt-set');
	element.dataset.bt = generation;
	function split(node: Text, offset: number) {
		const tail = node.splitText(offset);
		undo.push(() => {
			node.appendData(tail.data);
			tail.remove();
		});
		return tail;
	}
	for (const { fragment, offset, stop, left, right, full, cut, spacing } of changes) {
		const node = nodes[fragment];
		const piece = plan.fragments[fragment];
		if (!node) continue;
		if (stop && node instanceof Text && piece?.kind === 'text') {
			if (stop < node.length) split(node, stop);
			const span = element.ownerDocument.createElement('span');
			span.className = 'bt-adjust';
			if (full) span.classList.add('bt-full');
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
		if (classes === null && !element.className) element.removeAttribute('class');
		else if (classes !== null && classes.trim().split(/\s+/u).join(' ') === element.className)
			element.className = classes;
		delete element.dataset.bt;
	};
}
