const fontRoot = '/fonts/';

function fontBase(url: string) {
	const page = url === '/' ? 'index' : url.slice(1).replace(/(?:\.html|\/)$/, '');
	return `${fontRoot}pages/${page}`;
}

export const urls = {
	home: '/',
	posts: '/posts/',
	post: (slug: string) => `/posts/${slug}/`,
	friends: '/friends/',
	about: '/about/',
	search: '/search/',
	credits: '/credits/',
	notFound: '/404.html',
	rss: '/rss.xml',
	jsonFeed: '/feed.json',
	manifest: '/manifest.webmanifest',
	robots: '/robots.txt',
	sitemap: '/sitemap.xml',
	redirects: '/_redirects',
	linkCard: (slug?: string) => (slug ? `/og/posts/${slug}.png` : '/og/site.png'),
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
