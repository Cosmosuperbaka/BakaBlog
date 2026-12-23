// 构建期生成 1200×630 的分享图：题名、站名与日期，线和颜色与页面一致。
import type { PostItem as Post } from '../src/data/render.ts';
import type { SiteData } from '../src/data/views.ts';
import { color } from './palette.ts';

type Site = SiteData['site'];

// 分享图固定用日间配色。
const paper = color('paper').light;
const ink = color('ink').light;
const inkSoft = color('ink-soft').light;
const red = color('red').light;

type Style = Record<string, string | number>;
interface Node {
	type: 'div';
	props: { style: Style; children: (Node | string)[] };
}

const box = (style: Style, ...children: (Node | string)[]): Node => ({
	type: 'div',
	props: { style: { display: 'flex', ...style }, children },
});

/** 截到指定字数，避免长标题或长摘要撑破版面。 */
const clip = (text: string, max: number) =>
	[...text].length > max ? `${[...text].slice(0, max - 1).join('')}…` : text;

const brand = { fontFamily: 'Baka Fraunces, Baka Serif Black', fontWeight: 900 } as const;

function frame(...children: Node[]) {
	const tree = box(
		{
			width: '100%',
			height: '100%',
			boxSizing: 'border-box',
			flexDirection: 'column',
			justifyContent: 'space-between',
			padding: '64px 80px 56px',
			color: ink,
			fontFamily: 'Baka Serif',
			background: paper,
		},
		...children,
	);
	return { tree, width: 1200, height: 630 };
}

/** 站点默认图：刊头占满画面。 */
function siteCard(site: Site) {
	const han = /\p{Script=Han}/u.test(site.title);
	const size = Math.min(han ? 170 : 210, (han ? 1000 : 1800) / [...site.title].length);
	return frame(
		box({}),
		box(
			{ flexDirection: 'column', alignItems: 'center' },
			box({ ...brand, fontSize: size, fontStyle: 'italic', lineHeight: 1.1 }, site.title),
			box({ marginTop: 28, fontSize: 34, letterSpacing: 8 }, clip(site.subtitle, 24)),
		),
		box({ height: 7, borderTop: `2px solid ${ink}`, borderBottom: `2px solid ${ink}` }),
	);
}

function postCard(site: Site, post: Post) {
	const title = clip(post.title, 40);
	return frame(
		box(
			{
				justifyContent: 'space-between',
				alignItems: 'flex-end',
				paddingBottom: 18,
				borderBottom: `2px solid ${ink}`,
			},
			box({ ...brand, fontSize: 46, fontStyle: 'italic', lineHeight: 1.1 }, site.title),
			box({ fontFamily: 'Baka Serif Black', fontSize: 28, color: red }, post.category),
		),
		box(
			{ flexDirection: 'column' },
			box(
				{
					fontFamily: 'Baka Serif Black',
					fontSize: [...title].length > 22 ? 62 : 76,
					lineHeight: 1.3,
				},
				title,
			),
			box(
				{ marginTop: 22, fontSize: 28, lineHeight: 1.65, color: inkSoft },
				clip(post.summary, 68),
			),
		),
		box({ fontSize: 26, color: inkSoft }, post.dateText),
	);
}

export const drawCard = (site: Site, post?: Post) => (post ? postCard(site, post) : siteCard(site));
