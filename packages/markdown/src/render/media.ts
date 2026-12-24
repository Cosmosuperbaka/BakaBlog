import type { Element } from 'hast';
import { h } from 'hastscript';
import { webUrl } from '../address.ts';
import { isTag } from './inline.ts';
import type { RenderContext } from './types.ts';

export function siteHostname(host: string | undefined) {
	if (host) {
		try {
			return new URL(`https://${host}`).hostname;
		} catch {}
	}
}

export const external = { target: '_blank', rel: ['noopener', 'noreferrer'], dataExternal: '' };

export function decorateLink(link: Element, hostname: string | undefined) {
	const href = link.properties.href;
	const url = webUrl(href, true);
	if (!url || typeof href !== 'string') {
		delete link.properties.href;
		return;
	}
	if (/^(?:https?:|[/\\]{2})/i.test(href.trim()) && url.hostname && url.hostname !== hostname) {
		Object.assign(link.properties, { ...external, rel: [...external.rel] });
	}
}

const imageUrl = (src: unknown) =>
	typeof src === 'string' && !src.trimStart().startsWith('#') && !!webUrl(src);

/** 媒体库里登记的尺寸。地址里的汉字可以写成百分号编码，也可能编码得不对。 */
function mediaInfo(url: string, { media }: RenderContext) {
	const path = url.split(/[?#]/, 1)[0] as string;
	const info = media?.get(path);
	if (info) return info;
	try {
		return media?.get(decodeURI(path));
	} catch {}
}

function imageInfo(img: Element, context: RenderContext) {
	const props = img.properties;
	const caption = typeof props.title === 'string' ? props.title : '';
	delete props.title;
	props.loading = 'lazy';
	props.decoding = 'async';
	const src = typeof props.src === 'string' ? props.src : '';
	const size = /#(wide|full)$/.exec(src)?.[1] ?? 'normal';
	const url = src.replace(/#(?:wide|full)$/, '');
	if (imageUrl(url)) props.src = url;
	else delete props.src;
	const info = mediaInfo(url, context);
	if (info) Object.assign(props, { width: info.width, height: info.height });
	return { size, caption };
}

export function images() {
	const metadata = new WeakMap<Element, ReturnType<typeof imageInfo>>();
	return {
		inline(img: Element, context: RenderContext) {
			metadata.set(img, imageInfo(img, context));
			img.properties.className = ['md-inline-image'];
		},
		paragraph(p: Element) {
			const content = p.children.filter(
				(n) => !isTag(n, 'br') && (n.type !== 'text' || n.value.trim()),
			);
			if (!content.length) return;
			const items: { child: Element; img: Element }[] = [];
			for (const child of content) {
				if (isTag(child, 'img')) items.push({ child, img: child });
				else if (
					isTag(child, 'a') &&
					child.children.length === 1 &&
					isTag(child.children[0], 'img')
				)
					items.push({ child, img: child.children[0] });
				else return;
			}
			const figures = items.map(({ child, img }) => {
				delete img.properties.className;
				const { size, caption } = metadata.get(img) as ReturnType<typeof imageInfo>;
				const figure = h(
					'figure.md-figure',
					{ dataSize: items.length === 1 || size !== 'normal' ? size : undefined },
					child,
				);
				if (img.position) figure.position = img.position;
				const { width, height } = img.properties;
				if (items.length > 1 && typeof width === 'number' && typeof height === 'number')
					figure.properties.style = `--ratio: ${width / height}`;
				if (caption) figure.children.push(h('figcaption', caption));
				return figure;
			});
			return figures.length === 1
				? figures[0]
				: h('div.md-gallery', { dataCount: figures.length }, figures);
		},
	};
}

export function postcard(p: Element, context: RenderContext) {
	const content = p.children.filter((n) => n.type !== 'text' || n.value.trim());
	const link = content[0];
	if (content.length !== 1 || !isTag(link, 'a')) return;
	const href = link.properties.href;
	const slug = typeof href === 'string' && /^\/posts\/([^/?#]+)\/$/.exec(href)?.[1];
	const post = slug && context.posts?.get(slug);
	if (post)
		return h(
			'a.md-postcard',
			{ href },
			h('span.md-postcard-title', post.title),
			h('span.md-postcard-summary', post.summary),
			h(
				'span.md-postcard-meta',
				h('time', { dateTime: post.publishedAt }, post.dateText),
				` · ${post.category}`,
			),
		);
}
