import type { Element } from 'hast';
import { h } from 'hastscript';
import { limits } from './budget.ts';
import { isTag } from './inline.ts';
import type { RenderContext } from './types.ts';

export function webUrl(value: unknown, mail = false) {
	if (
		typeof value !== 'string' ||
		!value.trim() ||
		/\p{Cc}/u.test(value) ||
		/^https?:(?!\/\/)/i.test(value.trim())
	)
		return;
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

const positive = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
const imageUrl = (src: unknown) =>
	typeof src === 'string' && !src.trimStart().startsWith('#') && !!webUrl(src);

function placeholder(value: string) {
	if (/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(value)) return value;
	if (
		value.length <= limits.placeholderChars &&
		(value.length - value.indexOf(',') - 1) % 4 === 0 &&
		/^data:image\/(?:webp|png|jpeg|avif);base64,[a-zA-Z0-9+/]+={0,2}$/.test(value)
	)
		return `url("${value}")`;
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
		const width = positive(resolved?.width) ? resolved.width : info?.width;
		const height = positive(resolved?.height) ? resolved.height : info?.height;
		if (positive(width)) props.width = width;
		if (positive(height)) props.height = height;
		if (resolved) {
			if (imageUrl(resolved.src)) props.src = resolved.src;
			// 空白和逗号是 srcset 的分隔符，不能让一个候选引入另一个地址。
			const candidates = Array.isArray(resolved.sources)
				? resolved.sources.filter(
						(s) =>
							s &&
							imageUrl(s.src) &&
							!/[,\s]/u.test(s.src) &&
							Number.isInteger(s.width) &&
							s.width > 0,
					)
				: [];
			if (candidates.length) {
				props.srcSet = candidates.map((s) => `${s.src} ${BigInt(s.width)}w`).join(', ');
				if (
					typeof resolved.sizes === 'string' &&
					resolved.sizes.length <= limits.imageSizesChars &&
					/^[a-z\d\s(),.%:+*/<>=-]+$/i.test(resolved.sizes)
				)
					props.sizes = resolved.sizes;
			}
			if (resolved.full && imageUrl(resolved.full)) props.dataFull = resolved.full;
			const css = typeof resolved.placeholder === 'string' && placeholder(resolved.placeholder);
			if (css) props.style = `--placeholder: ${css}`;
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
				const figure = h(
					'figure.md-figure',
					{ dataSize: items.length === 1 || size !== 'normal' ? size : undefined },
					child,
				);
				if (img.position) figure.position = img.position;
				const { width, height } = img.properties;
				if (items.length > 1 && positive(width) && positive(height) && positive(width / height))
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
