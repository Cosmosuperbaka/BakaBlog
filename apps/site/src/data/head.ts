import { absolute, urls } from './urls.ts';
import type { PageInfo, SiteData } from './views.ts';

export function jsonLd(value: unknown) {
	return JSON.stringify(value).replaceAll('<', '\\u003c');
}

export function buildHead({ site, origin }: Pick<SiteData, 'site' | 'origin'>, info: PageInfo) {
	const { post, description } = info;
	const home = absolute(urls.home, origin);
	const title = info.url === urls.home ? site.title : `${info.title} · ${site.title}`;
	// 找不到的页面会出现在任何地址上，没有哪个地址算它的规范地址。
	const canonical =
		info.url === urls.notFound ? undefined : post?.canonicalUrl || absolute(info.url, origin);
	const image = absolute(urls.linkCard(post?.slug), origin);
	const author = {
		'@type': 'Person',
		'@id': `${home}#author`,
		name: site.author.name,
		description: site.author.bio,
		image: (site.author.avatar && absolute(site.author.avatar.src, origin)) || undefined,
		sameAs: site.author.links.map((link) => link.url),
	};
	const website = {
		'@type': 'WebSite',
		'@id': `${home}#website`,
		name: site.title,
		url: home,
		description: site.description,
		inLanguage: 'zh-CN',
		author: { '@id': author['@id'] },
	};
	const trail = [{ url: urls.home, title: site.title }];
	if (info.parent) trail.push(info.parent);
	if (info.url !== urls.home) trail.push(info);
	const breadcrumbs = {
		'@type': 'BreadcrumbList',
		itemListElement: trail.map((item, index) => ({
			'@type': 'ListItem',
			position: index + 1,
			name: item.title,
			item: absolute(item.url, origin),
		})),
	};
	const article = post && {
		'@type': 'BlogPosting',
		headline: post.title,
		description,
		image,
		url: canonical,
		mainEntityOfPage: canonical,
		author: { '@id': author['@id'] },
		isPartOf: { '@id': website['@id'] },
		datePublished: post.publishedAt,
		dateModified: post.contentUpdatedAt,
		keywords: post.tags,
		wordCount: post.words,
		articleSection: post.category,
		inLanguage: 'zh-CN',
	};
	const structured = {
		'@context': 'https://schema.org',
		'@graph': [website, author, breadcrumbs, ...(article ? [article] : [])],
	};
	const openGraph = {
		'og:title': title,
		'og:description': description,
		...(canonical && { 'og:url': canonical }),
		'og:type': post ? 'article' : 'website',
		'og:site_name': site.title,
		'og:locale': 'zh_CN',
		'og:image': image,
		'og:image:width': '1200',
		'og:image:height': '630',
		'og:image:alt': info.title,
		...(post && {
			'article:published_time': post.publishedAt,
			'article:modified_time': post.contentUpdatedAt,
			'article:author': site.author.name,
			'article:section': post.category,
		}),
	};
	const twitter = {
		'twitter:card': 'summary_large_image',
		'twitter:title': title,
		'twitter:description': description,
		'twitter:image': image,
		'twitter:image:alt': info.title,
	};
	return { title, description, canonical, openGraph, twitter, structured, noindex: !!info.noindex };
}
