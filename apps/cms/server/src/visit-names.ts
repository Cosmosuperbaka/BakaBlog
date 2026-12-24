import { domainToUnicode } from 'node:url';
import type { VisitDevice, VisitReport } from '@bakablog/contract';

type SourceKind = VisitReport['sources'][number]['kind'];

/** 从自己的页面点过来的，不算来源。 */
export const inside = '站内';
export const direct = '直接打开';
/** 当天新来的网站太多，不再逐个记名字时归到这里。 */
export const elsewhere = '其他网站';

/** 认得出的来源，按去掉 www. 的域名找，前面的先认。安卓应用打开时给的是包名。 */
const sites: [name: string, kind: SourceKind, host: RegExp][] = [
	['谷歌', 'search', /^google\.[a-z.]{2,6}$|^com\.google\.android\.googlequicksearchbox$/],
	['必应', 'search', /(^|\.)bing\.com$/],
	['百度贴吧', 'social', /^tieba\.baidu\.com$/],
	['百度', 'search', /(^|\.)baidu\.com$/],
	['搜狗', 'search', /(^|\.)sogou\.com$/],
	['360 搜索', 'search', /(^|\.)so\.com$/],
	['神马搜索', 'search', /(^|\.)sm\.cn$/],
	['DuckDuckGo', 'search', /(^|\.)duckduckgo\.com$/],
	['Yandex', 'search', /(^|\.)yandex\.[a-z.]{2,6}$/],
	['微信', 'social', /(^|\.)(weixin|weixin110|wx)\.qq\.com$/],
	['QQ', 'social', /(^|\.)qq\.com$/],
	['微博', 'social', /(^|\.)(weibo\.(com|cn)|t\.cn)$/],
	['知乎', 'social', /(^|\.)zhihu\.com$/],
	['小红书', 'social', /(^|\.)(xiaohongshu\.com|xhslink\.com)$/],
	['哔哩哔哩', 'social', /(^|\.)(bilibili\.com|b23\.tv)$/],
	['豆瓣', 'social', /(^|\.)douban\.com$/],
	['V2EX', 'social', /(^|\.)v2ex\.com$/],
	['GitHub', 'social', /(^|\.)github\.com$/],
	['X', 'social', /(^|\.)(x\.com|twitter\.com|t\.co)$/],
	['Reddit', 'social', /(^|\.)reddit\.com$/],
	['Hacker News', 'social', /^news\.ycombinator\.com$/],
	['Telegram', 'social', /(^|\.)(telegram\.org|t\.me)$|^org\.telegram\.messenger$/],
	['钉钉', 'social', /(^|\.)dingtalk\.com$/],
	['飞书', 'social', /(^|\.)(feishu\.cn|larksuite\.com)$/],
];

/** 应用里打开的网页多半没有引荐页，只能从浏览器标识看出来。名字与上面的一致，两种来法算在一起。 */
const apps: [name: string, agent: RegExp][] = [
	['微信', /MicroMessenger/i],
	['QQ', /\bQQ\//],
	['微博', /weibo/i],
	['知乎', /zhihu/i],
	['小红书', /xiaohongshu|xhs/i],
	['钉钉', /DingTalk/i],
	['飞书', /\b(?:Lark|Feishu)/i],
];

const kinds = new Map<string, SourceKind>([
	[direct, 'direct'],
	...sites.map(([name, kind]) => [name, kind] as const),
]);
export const sourceKind = (name: string) => kinds.get(name) ?? 'site';
/** 名字是这里定的，不是照抄引荐网址里的域名。 */
export const isNamed = (name: string) => name === inside || kinds.has(name);

// 套壳的都带着 Chrome 与 Safari 的字样，所以排在它们前面。
const browsers: [name: string, agent: RegExp][] = [
	...apps,
	['Edge', /\bEdg/],
	['Opera', /\bOPR\/|\bOPT\/|Opera/],
	['三星浏览器', /SamsungBrowser/],
	['华为浏览器', /HuaweiBrowser/],
	['小米浏览器', /MiuiBrowser/],
	['OPPO 浏览器', /HeyTapBrowser/],
	['vivo 浏览器', /VivoBrowser/],
	['QQ 浏览器', /QQBrowser/],
	['UC 浏览器', /UCBrowser|UCWEB/],
	['夸克', /Quark/],
	['Firefox', /Firefox|FxiOS/],
	['Chrome', /Chrom|CriOS/],
	['Safari', /Version\/.*Safari/],
];

// 鸿蒙与安卓的标识里带着 Linux，鸿蒙还可能带着 Android。
const systems: [name: string, agent: RegExp][] = [
	['鸿蒙', /HarmonyOS|OpenHarmony/],
	['iPadOS', /iPad/],
	['iOS', /iPhone|iPod/],
	['Android', /Android/],
	['Windows', /Windows/],
	['ChromeOS', /CrOS/],
	['macOS', /Macintosh/],
	['Linux', /Linux|X11/],
];

export const deviceName: Record<VisitDevice, string> = {
	phone: '手机',
	tablet: '平板',
	desktop: '电脑',
};

// CUBOT 是手机牌子。如今的浏览器都不再自称 compatible，这么写的是各家抓取程序。
const robots =
	/(?<!cu)bot|compatible;|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|prerender|externalhit|mediapartners|inspectiontool|archiver|monitor/i;
/** 不带浏览器标识的也不是人在看。 */
export const isRobot = (agent: string) => !agent || robots.test(agent);

const find = (list: [name: string, agent: RegExp][], agent: string) =>
	list.find(([, pattern]) => pattern.test(agent))?.[0];

export function describeAgent(agent: string, device: VisitDevice) {
	const system = find(systems, agent) ?? '其他';
	return {
		browser: find(browsers, agent) ?? '其他',
		// iPad 默认自称 Mac，只有页面看得出它是触屏的。
		system: system === 'macOS' && device !== 'desktop' ? 'iPadOS' : system,
	};
}

/** 正常的域名、应用包名与 IP。网址规范还许主机名里带等号、引号之类，那样的是有人编出来的。 */
const hostname = /^(?:[a-z\d_][\w.-]{0,252}|\[[a-f\d:]+\])$/i;
/** 引荐网址再长就不留了，只记是哪个网站。中文地址编码以后一个字占九个字符。 */
const longestLink = 500;

/** 从哪来，以及引荐页的网址。站外的多半只给到域名，那样的网址没有用处，不留。 */
export function describeSource(referrer: string, agent: string, site: string) {
	const url = URL.parse(referrer);
	if (!url || !/^(?:https?|android-app):$/.test(url.protocol) || !hostname.test(url.hostname))
		return { source: find(apps, agent) ?? direct, link: null };
	const address = url.origin + url.pathname;
	const link = address.length > longestLink ? null : address;
	if (url.origin === site) return { source: inside, link };
	const host = url.hostname.replace(/^www\./, '');
	return {
		source: sites.find(([, , pattern]) => pattern.test(host))?.[0] ?? domainToUnicode(host),
		link: /^http/.test(url.protocol) && url.pathname !== '/' ? link : null,
	};
}
