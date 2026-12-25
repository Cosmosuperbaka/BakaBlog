import { imageUrl } from '../../lib/base.ts';

/**
 * 预览按块更新：顶层的每个块按内容比对，没变的块原样留着（图片不重新加载、滚动不跳），
 * 只把变了的块换掉。源码行号会因为上面插了一行而整体变化，比对时不算它，留下的块再补上新行号。
 */

const LINE_ATTR = /\sdata-line="\d+"/g;

/** 块的比对键：去掉源码行号之后的 HTML。 */
export function blockKey(html: string): string {
	return html.replace(LINE_ATTR, '');
}

/**
 * 给新的每一块找一个可以沿用的旧块（旧块的下标），找不到为 -1；每个旧块最多用一次。
 * 先对齐首尾相同的部分（常见的是只改了中间一块），中间再按内容找，挪动过的块也能沿用。
 */
export function planPatch(oldKeys: readonly string[], newKeys: readonly string[]): number[] {
	const plan = newKeys.map(() => -1);
	let start = 0;
	while (start < oldKeys.length && start < newKeys.length && oldKeys[start] === newKeys[start]) {
		plan[start] = start;
		start++;
	}
	let endOld = oldKeys.length;
	let endNew = newKeys.length;
	while (endOld > start && endNew > start && oldKeys[endOld - 1] === newKeys[endNew - 1]) {
		endOld--;
		endNew--;
		plan[endNew] = endOld;
	}
	const pool = new Map<string, number[]>();
	for (let i = start; i < endOld; i++) {
		const key = oldKeys[i] as string;
		const list = pool.get(key);
		if (list) list.push(i);
		else pool.set(key, [i]);
	}
	for (let j = start; j < endNew; j++) {
		const reuse = pool.get(newKeys[j] as string)?.shift();
		if (reuse !== undefined) plan[j] = reuse;
	}
	return plan;
}

function keyOf(node: Node): string {
	return node instanceof Element ? blockKey(node.outerHTML) : `#text:${node.textContent}`;
}

/** 沿用旧块时把新的源码行号抄过去；两边去掉行号后完全相同，所以带行号的元素一一对应。 */
function syncLines(kept: Node, fresh: Node) {
	if (!(kept instanceof Element) || !(fresh instanceof Element)) return;
	const a = [kept, ...kept.querySelectorAll('[data-line]')];
	const b = [fresh, ...fresh.querySelectorAll('[data-line]')];
	const from = a.filter((el) => el.hasAttribute('data-line'));
	const to = b.filter((el) => el.hasAttribute('data-line'));
	for (const [i, el] of from.entries()) {
		const line = to[i]?.getAttribute('data-line');
		if (line && el.getAttribute('data-line') !== line) el.setAttribute('data-line', line);
	}
}

export interface PatchStats {
	kept: number;
	replaced: number;
}

/**
 * 用新的 HTML 更新容器的内容，返回沿用与替换的块数。渲染出来的图片地址是正文里的写法，这里换成后台里的。
 * prepare 在比对之前改动新内容，每次都要改得一样。
 */
export function applyPatch(
	container: Element,
	html: string,
	prepare?: (fresh: DocumentFragment) => void,
): PatchStats {
	const template = container.ownerDocument.createElement('template');
	template.innerHTML = html;
	for (const image of template.content.querySelectorAll('img[src]'))
		image.setAttribute('src', imageUrl(image.getAttribute('src') ?? ''));
	prepare?.(template.content);
	const fresh = [...template.content.childNodes].filter(
		(n) => n instanceof Element || (n.textContent ?? '').trim() !== '',
	);
	const old = [...container.childNodes];
	const plan = planPatch(old.map(keyOf), fresh.map(keyOf));
	const used = new Set<number>();
	const next = plan.map((index, j) => {
		const node = fresh[j] as Node;
		const kept = index >= 0 ? old[index] : undefined;
		if (!kept) return node;
		used.add(index);
		syncLines(kept, node);
		return kept;
	});
	for (const [i, node] of old.entries()) if (!used.has(i)) node.parentNode?.removeChild(node);
	for (const [i, node] of next.entries()) {
		const at = container.childNodes[i];
		if (at !== node) container.insertBefore(node, at ?? null);
	}
	return { kept: used.size, replaced: next.length - used.size };
}
