import { type ImageAsset, srcset } from './images.ts';
import {
	classes,
	type Element,
	type ElementContent,
	element,
	isElement,
	type Root,
} from './tree.ts';

/** 有没有读者看得见的东西：派生图，或者一段文字。 */
const visible = (nodes: ElementContent[]): boolean =>
	nodes.some((node) =>
		isElement(node)
			? node.tagName === 'picture' || visible(node.children)
			: node.type === 'text' && node.value.trim() !== '',
	);

function picture(img: Element, asset: ImageAsset) {
	const { sizes } = img.properties;
	const avif = { type: 'image/avif', srcSet: srcset(asset, 'avif'), sizes };
	return element('picture', {}, [element('source', avif, []), img]);
}

/**
 * 正文里的图换成双格式的派生图。图不在媒体库里、或者来自站外时，只留替代文字；
 * 图框里连替代文字和图注都没有，就整个去掉，不给读者留一块空白。
 */
export function placePictures(tree: Root, assets: ReadonlyMap<string, ImageAsset>) {
	function place(nodes: ElementContent[], framed: boolean): ElementContent[] {
		return nodes.flatMap((node): ElementContent[] => {
			if (!isElement(node)) return [node];
			if (node.tagName === 'img') {
				const asset = assets.get(String(node.properties.src));
				if (asset) return [picture(node, asset)];
				const value = String(node.properties.alt ?? '');
				if (!value) return [];
				const text = { type: 'text' as const, value };
				return [framed ? element('span', { className: ['md-alt'] }, [text]) : text];
			}
			const names = classes(node);
			const figure = names.includes('md-figure');
			const gallery = names.includes('md-gallery');
			node.children = place(node.children, framed || figure);
			if ((figure || gallery || node.tagName === 'a') && !visible(node.children)) return [];
			if (!gallery) return [node];
			const [only, second] = node.children;
			if (!isElement(only) || second) {
				node.properties.dataCount = node.children.length;
				return [node];
			}
			// 一组只剩一张，按单张的图排，免得被拉到整组那么宽。
			only.properties.dataSize ??= 'normal';
			delete only.properties.style;
			return [only];
		});
	}
	tree.children = place(tree.children as ElementContent[], false);
}
