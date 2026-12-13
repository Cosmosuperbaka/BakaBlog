// 构建期生成分享图：横版用于链接卡片，竖版带二维码，用于直接发图的平台。
import { channelNotes } from '@bakablog/contract';
import QRCode from 'qrcode';
import type { PostItem as Post } from '../src/data/render.ts';
import type { SiteData } from '../src/data/views.ts';

type Site = SiteData['site'];

// 分享图的颜色固定用日间配色，与页面令牌保持一致。
const paper = '#edf0ec';
const ink = '#1b2428';
const inkSoft = '#5e6b6c';
const rule = '#c9d0cb';
const accents = { life: '#9c2f4b', tech: '#1f6f8b' };

type Style = Record<string, string | number>;
interface Node {
	type: string;
	props: { style?: Style; children?: (Node | string)[] | string; src?: string };
}

const box = (style: Style, ...children: (Node | string)[]): Node => ({
	type: 'div',
	props: { style: { display: 'flex', ...style }, children },
});

/** 竖排站名：satori 不支持竖排，逐字叠成一列。 */
function verticalTitle(site: Site, size: number): Node {
	return box(
		{ flexDirection: 'column', fontSize: size, fontWeight: 400, lineHeight: 1.12, color: ink },
		...[...site.title].map((char) => box({}, char)),
	);
}

function channelLine(site: Site, post: Post | undefined, size: number): Node {
	if (!post) return box({ fontSize: size, color: inkSoft }, site.author.bio);
	return box(
		{ alignItems: 'center', fontSize: size, color: accents[post.channel], letterSpacing: 4 },
		box({
			width: size * 0.42,
			height: size * 0.42,
			borderRadius: 999,
			background: accents[post.channel],
			marginRight: size * 0.5,
		}),
		channelNotes[post.channel].name,
	);
}

/** 截到指定字数，避免长标题或长摘要撑破版面。 */
const clip = (text: string, max: number) =>
	[...text].length > max ? `${[...text].slice(0, max - 1).join('')}…` : text;

export function drawCard(site: Site, post?: Post, shareUrl?: string) {
	return shareUrl && post ? shareCard(site, post, shareUrl) : linkCard(site, post);
}

/** 1200×630 的链接卡片图；不传文章时生成站点默认图。 */
function linkCard(site: Site, post?: Post) {
	const title = post ? clip(post.title, 38) : site.subtitle;
	const summary = clip(post ? post.summary : site.description, 64);
	const tree = box(
		{
			width: '100%',
			height: '100%',
			boxSizing: 'border-box',
			background: paper,
			fontFamily: 'Baka Serif',
			padding: '70px 80px',
			borderLeft: `14px solid ${post ? accents[post.channel] : ink}`,
		},
		box(
			{ flexDirection: 'column', width: 850, justifyContent: 'space-between' },
			channelLine(site, post, 30),
			box(
				{ flexDirection: 'column' },
				box(
					{
						fontSize: post && [...title].length > 16 ? 60 : 76,
						fontWeight: 400,
						color: ink,
						lineHeight: 1.3,
					},
					title,
				),
				box({ fontSize: 30, color: inkSoft, lineHeight: 1.6, marginTop: 24, width: 850 }, summary),
			),
			box(
				{ fontSize: 26, color: inkSoft, borderTop: `1px solid ${rule}`, paddingTop: 22 },
				post ? `${site.author.name}　${post.dateText}` : site.author.name,
			),
		),
		box({ flex: 1, justifyContent: 'flex-end' }, verticalTitle(site, 104)),
	);
	return { tree, width: 1200, height: 630 };
}

/** 1080×1440 的竖版分享卡片，右下角是文章链接的二维码。 */
async function shareCard(site: Site, post: Post, url: string) {
	const qr = await QRCode.toDataURL(url, {
		margin: 0,
		width: 220,
		color: { dark: ink, light: paper },
	});
	const tree = box(
		{
			width: '100%',
			height: '100%',
			boxSizing: 'border-box',
			background: paper,
			fontFamily: 'Baka Serif',
			flexDirection: 'column',
			padding: '90px 90px 80px',
			borderTop: `18px solid ${accents[post.channel]}`,
		},
		box(
			{ justifyContent: 'space-between', alignItems: 'flex-start', width: 900 },
			channelLine(site, post, 36),
			verticalTitle(site, 92),
		),
		box(
			{ flexDirection: 'column', flex: 1, justifyContent: 'center', width: 900 },
			box(
				{
					fontSize: [...post.title].length > 14 ? 72 : 92,
					fontWeight: 400,
					color: ink,
					lineHeight: 1.35,
				},
				clip(post.title, 36),
			),
			box(
				{ fontSize: 38, color: inkSoft, lineHeight: 1.75, marginTop: 44, width: 900 },
				clip(post.summary, 90),
			),
		),
		box(
			{
				justifyContent: 'space-between',
				alignItems: 'flex-end',
				borderTop: `1px solid ${rule}`,
				paddingTop: 44,
				width: 900,
			},
			box(
				{ flexDirection: 'column', fontSize: 30, color: inkSoft, lineHeight: 1.7 },
				box({ color: ink, fontWeight: 400 }, site.author.name),
				box({}, post.dateText),
				box({}, '扫码阅读全文'),
			),
			{ type: 'img', props: { src: qr, style: { width: 220, height: 220 } } },
		),
	);
	return { tree, width: 1080, height: 1440 };
}
