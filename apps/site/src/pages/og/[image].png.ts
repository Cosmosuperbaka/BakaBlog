import type { Post } from '@bakablog/contract';
import type { APIRoute } from 'astro';
import { linkCard, shareCard } from '../../lib/og.ts';
import { postPath, posts } from '../../lib/posts.ts';

interface Props {
	post?: Post;
	variant: 'link' | 'share';
}

// 每篇文章两张：<slug>.png 给链接卡片，<slug>-card.png 给读者保存转发；另有站点默认图 site.png。
export function getStaticPaths() {
	return [
		{ params: { image: 'site' }, props: { variant: 'link' } satisfies Props },
		...posts.flatMap((post) => [
			{ params: { image: post.slug }, props: { post, variant: 'link' } satisfies Props },
			{ params: { image: `${post.slug}-card` }, props: { post, variant: 'share' } satisfies Props },
		]),
	];
}

export const GET: APIRoute<Props> = async ({ props, site }) => {
	const png =
		props.variant === 'share' && props.post
			? await shareCard(props.post, new URL(postPath(props.post), site).href)
			: await linkCard(props.post);
	return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
};
