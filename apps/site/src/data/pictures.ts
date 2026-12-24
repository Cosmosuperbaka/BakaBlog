import type { ImageAsset } from './images.ts';
import {
	classes,
	type Element,
	type ElementContent,
	element,
	isElement,
	type Root,
} from './tree.ts';
import { urls } from './urls.ts';

/**
 * 图在宽屏上占多宽，给浏览器挑派生图用；屏幕不够宽时按铺满算。认得 auto 的浏览器在懒加载时
 * 直接按实际的宽度挑。share 是并排几张时这一张占的份额。
 */
function sizesOf(size: unknown, share = 1) {
	const width = { wide: 63, full: 67 }[String(size)] ?? 45;
	const from = width > 45 ? 71 : 48;
	const part = (value: number) => Number((value * share).toFixed(2));
	return `(min-width: ${from}rem) ${part(width)}rem, ${part(100)}vw`;
}

/** 夹在字里的图和字一样高。 */
const inline = ({ width, height }: ImageAsset) => `${Math.ceil((1.5 * width) / height)}rem`;

const srcSet = (files: { src: string; width: number }[]) =>
	files.map(({ src, width }) => `${src} ${width}w`).join(', ');

/** 一张派生图。先给整段的动画，不想看动效的读者跳过它；再给 AVIF，都用不了时是 img 自己的 WebP。 */
export function picture(
	attributes: Element['properties'],
	{ src, width, height, placeholder, variants, motion }: ImageAsset,
	sizes = sizesOf('normal'),
) {
	const files = (format: 'avif' | 'webp') =>
		srcSet(variants.map((variant) => ({ src: variant[format], width: variant.width })));
	const moving = motion && {
		type: 'image/webp',
		media: '(prefers-reduced-motion: no-preference)',
		srcSet: srcSet(motion.map(({ webp, width }) => ({ src: webp, width }))),
		sizes,
	};
	return element('picture', {}, [
		...(moving ? [element('source', moving, [])] : []),
		element('source', { type: 'image/avif', srcSet: files('avif'), sizes }, []),
		element(
			'img',
			{
				...attributes,
				src,
				srcSet: files('webp'),
				sizes,
				width,
				height,
				style: `--placeholder: ${placeholder}`,
			},
			[],
		),
	]);
}

/** 有没有读者看得见的东西：派生图，或者一段文字。 */
const visible = (nodes: ElementContent[]): boolean =>
	nodes.some((node) =>
		isElement(node)
			? node.tagName === 'picture' || visible(node.children)
			: node.type === 'text' && node.value.trim() !== '',
	);

/** 并排的几张按宽高比分宽度。 */
function shares(figures: ElementContent[]) {
	const ratios = figures.map((node) => {
		const style = isElement(node) ? String(node.properties.style ?? '') : '';
		return Number(/--ratio: ([\d.e+-]+)/u.exec(style)?.[1] ?? 1);
	});
	const total = ratios.reduce((sum, ratio) => sum + ratio, 0);
	return ratios.map((ratio) => ratio / total);
}

/**
 * 正文里的图换成派生图，指向媒体库的链接也换成站内的文件。图不在媒体库里、或者来自站外时，
 * 只留替代文字；图框里连替代文字和图注都没有，就整个去掉，不给读者留一块空白。
 */
export function placeMedia(tree: Root, find: (path: string) => ImageAsset | undefined) {
	function media(address: unknown) {
		const path = String(address ?? '').split(/[?#]/, 1)[0] ?? '';
		return path.startsWith(urls.media) ? find(path) : undefined;
	}
	function place(nodes: ElementContent[], framed: boolean, sizes?: string): ElementContent[] {
		return nodes.flatMap((node): ElementContent[] => {
			if (!isElement(node)) return [node];
			const { properties } = node;
			if (node.tagName === 'img') {
				const asset = media(properties.src);
				if (asset) return [picture(properties, asset, `auto, ${sizes ?? inline(asset)}`)];
				const value = String(properties.alt ?? '');
				if (!value) return [];
				const text = { type: 'text' as const, value };
				return [framed ? element('span', { className: ['md-alt'] }, [text]) : text];
			}
			if (node.tagName === 'a' && String(properties.href).startsWith(urls.media))
				properties.href = media(properties.href)?.src;
			const names = classes(node);
			const figure = names.includes('md-figure');
			const gallery = names.includes('md-gallery');
			const top = nodes === tree.children;
			if (gallery) {
				const parts = shares(node.children);
				node.children = node.children.flatMap((child, index) =>
					place([child], true, sizesOf(top && 'wide', parts[index])),
				);
			} else
				node.children = place(
					node.children,
					framed || figure,
					figure ? (sizes ?? sizesOf(top && properties.dataSize)) : sizes,
				);
			if ((figure || gallery || node.tagName === 'a') && !visible(node.children)) return [];
			if (!gallery) return [node];
			const [only, second] = node.children;
			if (!isElement(only) || second) {
				properties.dataCount = node.children.length;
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
