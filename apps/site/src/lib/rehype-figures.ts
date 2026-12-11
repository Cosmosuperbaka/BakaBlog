import type { Media } from '@bakablog/contract';

// 只用到 hast 的很小一部分，直接写出结构，不为此引入类型包。
interface HastNode {
	type: string;
	tagName?: string;
	properties?: Record<string, unknown>;
	children?: HastNode[];
	value?: string;
}

interface Options {
	media: Media[];
}

/**
 * 正文图片的统一处理：
 * - 站内媒体补上宽高，避免加载时版面跳动；
 * - 独占一段的图片改成 figure，title 作图注；
 * - 一律懒加载并异步解码。
 */
export function rehypeFigures({ media }: Options) {
	const byPath = new Map(media.map((item) => [item.path, item]));

	function decorate(img: HastNode) {
		img.properties ??= {};
		const props = img.properties;
		const item = byPath.get(decodeURI(String(props.src ?? '')));
		if (item) {
			props.width = item.width;
			props.height = item.height;
		}
		props.loading = 'lazy';
		props.decoding = 'async';
		props['data-zoomable'] = '';
	}

	function walk(node: HastNode) {
		if (!node.children) return;
		node.children = node.children.map((child) => {
			if (child.type !== 'element') return child;
			if (child.tagName === 'img') {
				decorate(child);
				return child;
			}
			const meaningful = (child.children ?? []).filter(
				(inner) => !(inner.type === 'text' && !inner.value?.trim()),
			);
			const only = meaningful[0];
			if (child.tagName === 'p' && meaningful.length === 1 && only?.tagName === 'img') {
				decorate(only);
				const caption = only.properties?.title;
				if (only.properties) delete only.properties.title;
				const figure: HastNode = {
					type: 'element',
					tagName: 'figure',
					properties: {},
					children: [only],
				};
				if (typeof caption === 'string' && caption) {
					figure.children?.push({
						type: 'element',
						tagName: 'figcaption',
						properties: {},
						children: [{ type: 'text', value: caption }],
					});
				}
				return figure;
			}
			walk(child);
			return child;
		});
	}

	return (tree: HastNode) => walk(tree);
}
