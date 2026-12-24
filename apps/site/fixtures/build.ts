import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
	type ExportSnapshot,
	exportSnapshotSchema,
	type Media,
	type PublicComment,
} from '@bakablog/contract';
import sharp from 'sharp';
import { digest, save } from '../scripts/files.ts';
import { urls } from '../src/data/urls.ts';

const prose = (slug: string) => readFileSync(join(import.meta.dirname, `${slug}.md`), 'utf8');
const ref = (mediaId: string, alt: string) => ({ mediaId, alt });
const wave = ref('wave', '拍上防波堤的浪');
const flower = ref('flower', '一盆水仙');
const fishing = ref('fishing', '钓鱼的人');

async function picture(
	root: string,
	id: string,
	width: number,
	height: number,
	background: string,
): Promise<Media> {
	const filename = `${id}.png`;
	const bytes = await sharp({ create: { width, height, channels: 3, background } })
		.png()
		.toBuffer();
	await save(join(root, id, filename), bytes);
	return {
		id,
		filename,
		width,
		height,
		size: bytes.length,
		mime: 'image/png',
		sha256: digest(bytes),
		path: `${urls.media}${id}/${filename}`,
		createdAt: '2026-11-23T02:00:00Z',
	};
}

function published(day: string, hour = 12) {
	const time = new Date(`${day}T${hour}:00:00+08:00`).toISOString();
	return {
		version: 1,
		createdAt: time,
		updatedAt: time,
		status: 'published' as const,
		publishedAt: time,
	};
}

function comment(
	postId: string | null,
	id: string,
	nickname: string,
	body: string,
	parentId: string | null = null,
): PublicComment {
	return {
		id,
		postId,
		parentId,
		nickname,
		body,
		isOwner: nickname === '小满',
		website: null,
		createdAt: `2026-12-11T10:0${id}:00Z`,
	};
}

type Article = ExportSnapshot['posts'][number];
function article(
	day: string,
	slug: string,
	category: Article['category'],
	title: string,
	tags: string[],
	summary: string,
	body: string,
	extra: Partial<Article> = {},
): Article {
	return {
		...published(day),
		id: slug,
		slug,
		category,
		title,
		tags,
		summary,
		body,
		cover: null,
		origin: 'manual',
		canonicalUrl: null,
		scheduledAt: null,
		scheduledBy: null,
		previousSlugs: [],
		deletedAt: null,
		contentUpdatedAt: published(day).updatedAt,
		commentsEnabled: true,
		comments: [],
		...extra,
	};
}

const posts = [
	article(
		'2026-12-08',
		'compose',
		'技术',
		'给博客写一个排版引擎',
		['排版', '前端'],
		'浏览器断行是贪心的，标点也不懂得让位。这篇记录怎么把每一行先算好，再交给浏览器去画。',
		prose('compose'),
		{
			previousSlugs: ['line-breaks', 'typesetting'],
			updatedAt: '2026-12-10T11:00:00Z',
			contentUpdatedAt: '2026-12-10T11:00:00Z',
			comments: [
				{
					...comment(
						'compose',
						'7',
						'排字房的猫',
						'禁则那段写得清楚。标点挤压有没有考虑过行首的左括号？',
					),
					website: 'https://example.com/cat',
				},
				comment(
					'compose',
					'8',
					'小满',
					'考虑了，行首的左括号也收掉半个字。\n下一篇专门写这个。',
					'7',
				),
				comment(
					'compose',
					'9',
					'Lin',
					'顺手贴一个参考链接：https://example.com/a/very/long/path/that/keeps/going/without/any/natural/break/points/at/all',
				),
			],
		},
	),
	article(
		'2026-11-23',
		'sea',
		'生活',
		'雨停之后去看海',
		['出门', '海'],
		'台风过境的第三天，坐最早一班车去了海边。浪还很高，防波堤上只有几个钓鱼的人。',
		prose('sea'),
		{
			cover: wave,
			comments: [
				comment('sea', '1', '阿沅', '早班车上还能看见日出吗？'),
				comment('sea', '2', '小满', '可以，记得坐左边。', '1'),
				comment('sea', '3', '南风', '我也坐过那班车，司机会开收音机。', '1'),
				comment('sea', '4', '阿禾', '喜欢那张浪。'),
			],
		},
	),
	article(
		'2026-10-17',
		'sqlite',
		'技术',
		'用 SQLite 存下一切',
		['数据库', '后端'],
		'一个人的博客用不着数据库集群。讲讲单文件数据库怎么扛住内容、媒体索引和全文检索。',
		'## 备份\n\n把文章、标签和照片的索引放进同一个库，备份时就少惦记两件事。照片本身还是另存一份。',
	),
	article(
		'2026-09-02',
		'agent',
		'技术',
		'让 Agent 替我发文章',
		['MCP', '自动化'],
		'给 CMS 接上 MCP 之后，写完的稿子说一句话就能发出去。权限该怎么划，哪些事不能让它做。',
		`改稿和发布是两件事。前者随时可以做，后者得等我说好。\n\n[上一篇](${urls.post('draft')})`,
	),
	article(
		'2026-08-15',
		'draft',
		'技术',
		'留一份昨天的草稿',
		['后端', '数据库'],
		'改了半天，还是第一句最好。',
		'存下每次改动，顺手记上改稿的时间。现在可以放心删掉第一句了。',
	),
	article(
		'2026-07-07',
		'pier',
		'生活',
		'渡口的风',
		['海', '出门'],
		'船还没开，帽子先走了。',
		'船靠岸时，卖票的阿姨从栏杆上取下我的帽子。她说这是今天的第三顶。',
		{ cover: fishing },
	),
	article(
		'2026-06-14',
		'static',
		'技术',
		'把博客装进一个文件夹',
		['前端'],
		'关掉服务器，文章还在。',
		'写完一篇文章，把正文和图片一起打包。断开网络才发现，原来还少带了一套字。',
	),
	article(
		'2026-05-18',
		'lamp',
		'随笔',
		'换灯泡',
		['家'],
		'客厅忽然亮了许多。',
		'灯罩洗干净了才发现，旧灯泡其实没坏。',
	),
	article(
		'2026-04-06',
		'lost',
		'随笔',
		'在陌生城市迷路的下午',
		['出门'],
		'手机没电以后，我第一次认真看了路牌。',
		'街名都和树有关。沿着梧桐走到底，拐进香樟，再问一次路，就到车站了。',
	),
	article(
		'2026-03-20',
		'spring',
		'生活',
		'春分的窗台',
		['家', '节气'],
		'白天和夜晚各分一半。',
		'水仙谢了，空出来的盆里种了两棵葱。',
		{ cover: flower },
	),
	article(
		'2026-02-10',
		'backup',
		'技术',
		'试着恢复一次备份',
		['自动化'],
		'文件在，不代表能用。',
		'找了个空目录，照着半年前的笔记从头走了一遍。漏掉的那一步现在用红笔圈了起来。',
	),
	article(
		'2026-01-03',
		'library',
		'生活',
		'还书日',
		['出门'],
		'新年第一趟出门。',
		'夹在书里的车票掉了出来。原来上次借书还是秋天。',
		{ commentsEnabled: false },
	),
	article(
		'2025-12-21',
		'solstice',
		'生活',
		'冬至，饺子和一本旧相册',
		['家', '节气'],
		'妈妈和面的时候，我在柜子顶上翻到一本塑料封皮的相册，里面的人都比现在年轻。',
		'我拿着照片问妈妈这是谁。她看了好一会儿，说那是第一次来家里吃饭的爸爸。',
	),
];

export async function buildFixture(root: string): Promise<ExportSnapshot> {
	const snapshot: ExportSnapshot = {
		generatedAt: '2026-12-12T00:00:00Z',
		site: {
			version: 1,
			title: 'BakaBlog',
			subtitle: '生活与代码的随笔集',
			description: '这里放两类东西：过日子时想记住的，和写代码时弄明白的。',
			timezone: 'Asia/Shanghai',
			commentsEnabled: true,
			guestbookEnabled: true,
			friendApplyEnabled: true,
			categories: ['技术', '生活', '随笔', '游戏'],
			license: 'reserved',
			analytics: true,
			author: {
				name: '小满',
				bio: '写字，写代码，偶尔出门。',
				avatar: flower,
				links: [{ label: '主页', url: 'https://example.com' }],
			},
			footer: { since: 2025, icp: '', police: '', note: '' },
			verification: { google: '', baidu: '', bing: '' },
		},
		posts,
		submissions: null,
		guestbookComments: [
			comment(null, '5', '麦子', '来坐一会儿。'),
			comment(null, '6', '小满', '欢迎，茶刚泡好。', '5'),
		],
		friends: [
			{
				id: 'wheat',
				version: 1,
				name: '麦田',
				url: 'https://example.com/wheat',
				avatarUrl: null,
				description: '记下阳台上长出来的东西。',
				sort: 1,
			},
			{
				id: 'wind',
				version: 1,
				name: '南风',
				url: 'https://example.com/wind',
				avatarUrl: null,
				description: '拍船，也拍等船的人。',
				sort: 2,
			},
		],
		about: {
			version: 1,
			body: prose('about'),
			updatedAt: '2026-12-09T10:00:00Z',
		},
		media: await Promise.all([
			picture(root, 'wave', 1920, 1080, '#8eaebb'),
			picture(root, 'fishing', 960, 1440, '#718692'),
			picture(root, 'flower', 600, 600, '#b4c5a4'),
		]),
	};
	return exportSnapshotSchema.parse(snapshot);
}
