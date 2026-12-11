import type { Element } from 'hast';
import { h } from 'hastscript';
import { isTag } from './inline.ts';
import type { RenderContext } from './types.ts';

export function webUrl(value: unknown, mail = false) {
	if (typeof value !== 'string' || !value.trim()) return;
	try {
		const url = new URL(value, 'https://example.com/');
		if (
			url.protocol === 'https:' ||
			url.protocol === 'http:' ||
			(mail && url.protocol === 'mailto:')
		)
			return url;
	} catch {}
}

export function decorateLink(link: Element, context: RenderContext) {
	const href = link.properties.href;
	const url = webUrl(href, true);
	if (!url || typeof href !== 'string') {
		delete link.properties.href;
		return;
	}
	if (
		/^(?:https?:|[/\\]{2})/i.test(href.trim()) &&
		url.hostname &&
		url.hostname !== context.siteHost?.toLowerCase()
	) {
		Object.assign(link.properties, {
			target: '_blank',
			rel: ['noopener', 'noreferrer'],
			dataExternal: '',
		});
	}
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
	if (webUrl(url) && !url.startsWith('#')) props.src = url;
	else delete props.src;
	if (/^\/media\/[^/?#]+\/[^/?#]+/.test(url)) {
		const path = url.split(/[?#]/, 1)[0] as string;
		let key = path;
		if (!context.media?.has(path)) {
			try {
				key = decodeURI(path);
			} catch {}
		}
		const info = context.media?.get(key);
		const resolved = context.resolveImage?.(key, info);
		const width = resolved?.width ?? info?.width;
		const height = resolved?.height ?? info?.height;
		if (width && Number.isFinite(width) && width > 0) props.width = width;
		if (height && Number.isFinite(height) && height > 0) props.height = height;
		if (resolved) {
			if (webUrl(resolved.src)) props.src = resolved.src;
			if (resolved.srcset) props.srcSet = resolved.srcset;
			if (resolved.sizes) props.sizes = resolved.sizes;
			if (resolved.full && webUrl(resolved.full)) props.dataFull = resolved.full;
			if (resolved.placeholder) props.style = `--placeholder: ${resolved.placeholder}`;
		}
	}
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
				const figure = h('figure.md-figure', { dataSize: size }, child);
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
			{ href, dataChannel: post.channel },
			h('span.md-postcard-title', post.title),
			h('span.md-postcard-summary', post.summary),
			h('time.md-postcard-date', { dateTime: post.publishedAt }, post.dateText),
		);
}
