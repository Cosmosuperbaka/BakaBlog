// 构建期生成分享图：横版用于链接卡片，竖版带二维码，用于直接发图的平台。
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Post } from '@bakablog/contract';
import { Resvg } from '@resvg/resvg-js';
import QRCode from 'qrcode';
import satori from 'satori';
import { hanDate } from './format.ts';
import { channels, publishedAt } from './posts.ts';
import { site } from './snapshot.ts';

// 分享图的颜色固定用日间配色，与页面令牌保持一致。
const paper = '#edf0ec';
const ink = '#1b2428';
const inkSoft = '#5e6b6c';
const rule = '#c9d0cb';
const accents = { life: '#9c2f4b', tech: '#1f6f8b' };

const fontDir = join(process.cwd(), 'node_modules', '@fontsource', 'noto-serif-sc', 'files');
const fonts = ([400, 700, 900] as const).flatMap((weight) =>
	['latin', 'chinese-simplified'].map((subset) => ({
		// 两个子集必须用不同的名字，同名时 satori 只会用先注册的那一份。
		name: subset,
		weight,
		style: 'normal' as const,
		data: readFileSync(join(fontDir, `noto-serif-sc-${subset}-${weight}-normal.woff`)),
	})),
);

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
function verticalTitle(size: number): Node {
	return box(
		{ flexDirection: 'column', fontSize: size, fontWeight: 900, lineHeight: 1.12, color: ink },
		...[...site.title].map((char) => box({}, char)),
	);
}

function channelLine(post: Post | undefined, size: number): Node {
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
		channels[post.channel].name,
	);
}

/** 截到指定字数，避免长标题或长摘要撑破版面。 */
const clip = (text: string, max: number) =>
	[...text].length > max ? `${[...text].slice(0, max - 1).join('')}…` : text;

async function toPng(tree: Node, width: number, height: number): Promise<Buffer> {
	// satori 的类型以 React 节点为准，这里的普通对象结构与之兼容。
	const svg = await satori(tree as unknown as Parameters<typeof satori>[0], {
		width,
		height,
		fonts,
	});
	return new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng();
}

/** 1200×630 的链接卡片图；不传文章时生成站点默认图。 */
export function linkCard(post?: Post): Promise<Buffer> {
	const title = post ? clip(post.title, 38) : site.subtitle;
	const summary = clip(post ? post.summary : site.description, 64);
	const tree = box(
		{
			width: '100%',
			height: '100%',
			boxSizing: 'border-box',
			background: paper,
			fontFamily: 'latin, chinese-simplified',
			padding: '70px 80px',
			borderLeft: `14px solid ${post ? accents[post.channel] : ink}`,
		},
		box(
			{ flexDirection: 'column', width: 850, justifyContent: 'space-between' },
			channelLine(post, 30),
			box(
				{ flexDirection: 'column' },
				box(
					{
						fontSize: post && [...title].length > 16 ? 60 : 76,
						fontWeight: 900,
						color: ink,
						lineHeight: 1.3,
					},
					title,
				),
				box({ fontSize: 30, color: inkSoft, lineHeight: 1.6, marginTop: 24, width: 850 }, summary),
			),
			box(
				{ fontSize: 26, color: inkSoft, borderTop: `1px solid ${rule}`, paddingTop: 22 },
				post ? `${site.author.name}　${hanDate(publishedAt(post))}` : site.author.name,
			),
		),
		box({ flex: 1, justifyContent: 'flex-end' }, verticalTitle(104)),
	);
	return toPng(tree, 1200, 630);
}

/** 1080×1440 的竖版分享卡片，右下角是文章链接的二维码。 */
export async function shareCard(post: Post, url: string): Promise<Buffer> {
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
			fontFamily: 'latin, chinese-simplified',
			flexDirection: 'column',
			padding: '90px 90px 80px',
			borderTop: `18px solid ${accents[post.channel]}`,
		},
		box(
			{ justifyContent: 'space-between', alignItems: 'flex-start', width: 900 },
			channelLine(post, 36),
			verticalTitle(92),
		),
		box(
			{ flexDirection: 'column', flex: 1, justifyContent: 'center', width: 900 },
			box(
				{
					fontSize: [...post.title].length > 14 ? 72 : 92,
					fontWeight: 900,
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
				box({ color: ink, fontWeight: 700 }, site.author.name),
				box({}, hanDate(publishedAt(post))),
				box({}, '扫码阅读全文'),
			),
			{ type: 'img', props: { src: qr, style: { width: 220, height: 220 } } },
		),
	);
	return toPng(tree, 1080, 1440);
}
