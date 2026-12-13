import type { Channel } from '@bakablog/contract';

export function segment(name: string) {
	return /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)|^~|\.html$|[. ]$|[\p{Cc}<>:"/\\|?*#%]/iu.test(
		name,
	)
		? `~${Buffer.from(name).toString('base64url')}`
		: name;
}

const fontRoot = '/fonts/';

function fontBase(url: string) {
	const page = url === '/' ? 'index' : url.slice(1).replace(/(?:\.html|\/)$/, '');
	return `${fontRoot}pages/${page}`;
}

export const urls = {
	home: '/',
	channel: (channel: Channel) => `/${channel}/`,
	post: (slug: string) => `/posts/${slug}/`,
	page: (slug: string) => `/${slug}/`,
	notes: '/notes/',
	albums: '/albums/',
	album: (slug: string) => `/albums/${slug}/`,
	projects: '/projects/',
	tags: '/tags/',
	tag: (tag: string) => `/tags/${encodeURIComponent(segment(tag))}/`,
	series: '/series/',
	collection: (name: string) => `/series/${encodeURIComponent(segment(name))}/`,
	archive: '/archive/',
	friends: '/friends/',
	guestbook: '/guestbook/',
	search: '/search/',
	credits: '/credits/',
	notFound: '/404.html',
	feed: (format: 'rss' | 'json', channel?: Channel) =>
		`${channel ? `/${channel}` : ''}/${format === 'rss' ? 'rss.xml' : 'feed.json'}`,
	manifest: '/manifest.webmanifest',
	robots: '/robots.txt',
	sitemap: '/sitemap.xml',
	redirects: '/_redirects',
	linkCard: (slug?: string) => (slug ? `/og/posts/${slug}.png` : '/og/site.png'),
	shareCard: (slug: string) => `/og/share/${slug}.png`,
	icon: '/favicon.png',
	touchIcon: '/apple-touch-icon.png',
	media: '/media/',
	fonts: fontRoot,
	fontStyle: (url: string) => `${fontBase(url)}.css`,
	tables: (url: string) => `${fontBase(url)}.json`,
	tokens: `${fontRoot}tokens.css`,
};

export function absolute(path: string, origin: string) {
	return new URL(path, origin).href;
}
