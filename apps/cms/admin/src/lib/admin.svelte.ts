import { createClient, type Transport } from './api.ts';
import { at } from './base.ts';
import { hasUnsaved, leaveMessage } from './leave-guard.svelte.ts';
import { deployments, overview } from './operations.svelte.ts';
import { postEditor } from './post-editor.svelte.ts';
import { Task } from './state.svelte.ts';
import { readTrail, writeTrail } from './trail.ts';

/** 各页在浏览器里的路径，已经带上后台所在的那一段。 */
export const paths = {
	posts: at('/'),
	trash: at('/trash'),
	friends: at('/friends'),
	comments: at('/comments'),
	about: at('/about'),
	visits: at('/visits'),
	site: at('/settings'),
	library: at('/settings/media'),
	tokens: at('/settings/tokens'),
	guide: at('/settings/guide'),
	deploy: at('/settings/deploy'),
	activity: at('/settings/activity'),
	backup: at('/settings/backup'),
	login: at('/login'),
};

export const editPath = (id: string | null) => at(`/posts/${id ? encodeURIComponent(id) : 'new'}`);
export const revisionPath = (id: string, revisionId?: string) =>
	`${editPath(id)}/revisions${revisionId ? `/${encodeURIComponent(revisionId)}` : ''}`;

type Route = {
	page: keyof typeof paths | 'edit' | 'revisions' | 'missing';
	id?: string;
	revisionId?: string;
};
const trim = (path: string) => path.replace(/\/+$/, '');
const articles = at('/posts/');
export function match(path: string): Route {
	const clean = trim(path);
	for (const page of Object.keys(paths) as (keyof typeof paths)[]) {
		if (clean === trim(paths[page])) return { page };
	}
	const article = clean.startsWith(articles) ? clean.slice(articles.length) : '';
	const parts = /^([^/]+)(?:\/(revisions)(?:\/([^/]+))?)?$/.exec(article);
	if (parts?.[1]) {
		try {
			const id = decodeURIComponent(parts[1]);
			if (id === 'new') return { page: parts[2] ? 'missing' : 'edit' };
			if (!parts[2]) return { page: 'edit', id };
			return parts[3]
				? { page: 'revisions', id, revisionId: decodeURIComponent(parts[3]) }
				: { page: 'revisions', id };
		} catch {
			return { page: 'missing' };
		}
	}
	return { page: 'missing' };
}

export function createAdmin(browser: Window, transport?: Transport) {
	const { location, history } = browser;
	const address = () => location.pathname + location.search + location.hash;
	const auth = new Task();
	let authenticated = $state<boolean | null>(null);
	let readerOrigin = $state<string | null>(null);
	let password = $state('');
	let route = $state.raw(match(location.pathname));
	let version = $state(0);
	let index = history.state?.index ?? 0;
	let here = address();
	const trail = readTrail(browser.sessionStorage, paths.posts);
	let editor: ReturnType<typeof postEditor> | null = null;
	/** 用着用着会话没了，页面与没存的内容都留着：asking 是登录框开着，later 是站主先把它关上了。 */
	let lapsed = $state<'asking' | 'later' | null>(null);
	const api = createClient({ ...(transport && { fetch: transport }), onExpired: expire });
	const summary = overview(api);
	const deploy = deployments(api, summary);

	function sync(remount = true) {
		const before = route;
		here = address();
		route = match(location.pathname);
		// 在同一篇文章的历史版本之间来回看，页面还是那一页，只换右边显示的版本。
		const browsing =
			before.page === 'revisions' && route.page === 'revisions' && before.id === route.id;
		if (remount && !browsing) version++;
	}
	/** 离开眼前这一页之前，记下滚到了哪里。 */
	function leave() {
		const top = browser.scrollY;
		trail.tops[index] = top;
		if (route.page === 'posts' || route.page === 'trash') trail.list = { path: here, top };
	}
	function replace(path: string, remount = true) {
		history.replaceState({ index }, '', path);
		sync(remount);
	}
	function expire() {
		if (authenticated) {
			// 关上过登录框的，自动保存被拒时不再弹出来打断写作；别的操作被拒才再问。
			if (lapsed !== 'later' || !editor?.autosaving) lapsed = 'asking';
			return;
		}
		authenticated = false;
		if (match(location.pathname).page !== 'login')
			replace(`${paths.login}?next=${encodeURIComponent(address())}`);
	}
	function enter() {
		const returning = lapsed !== null;
		lapsed = null;
		authenticated = true;
		if (route.page === 'login') {
			const next = new URLSearchParams(location.search).get('next');
			const target = next && /^\/(?![\\/])/.test(next) ? new URL(next, location.origin) : null;
			// 只回后台自己的页面：同一个域名下可能还有前台。
			replace(
				target?.origin === location.origin &&
					target.pathname.startsWith(paths.posts) &&
					match(target.pathname).page !== 'login'
					? target.pathname + target.search + target.hash
					: paths.posts,
			);
		} else if (returning) {
			// 手上有没存的就原样接着用；没有就把这一页重读一遍，补上刚才没读出来的。
			if (editor?.needsConfirmation) void editor.resume();
			else if (!hasUnsaved()) {
				leave();
				version++;
			}
		}
		void summary.load();
		void deploy.loadStatus();
	}
	function canLeave() {
		if (editor?.needsConfirmation) return browser.confirm('文章尚未保存或正在操作，确定离开？');
		return !hasUnsaved() || browser.confirm(leaveMessage);
	}
	function go(path: string, top = 0) {
		if (address() === path || !canLeave()) return;
		leave();
		history.pushState({ index: ++index }, '', path);
		trail.tops[index] = top;
		sync();
	}
	function pop() {
		const next = history.state?.index ?? 0;
		if (next === index) return;
		if (!canLeave()) {
			history.go(index - next);
			return;
		}
		leave();
		index = next;
		sync();
		if (authenticated === false) expire();
		else if (authenticated && !lapsed && route.page === 'login') enter();
	}
	function click(event: MouseEvent) {
		if (
			event.defaultPrevented ||
			event.button ||
			event.altKey ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey
		)
			return;
		const anchor = event.target instanceof Element && event.target.closest('a');
		if (
			!anchor ||
			anchor.target ||
			anchor.hasAttribute('download') ||
			anchor.origin !== location.origin
		)
			return;
		if (match(anchor.pathname).page === 'missing') return;
		event.preventDefault();
		go(anchor.pathname + anchor.search + anchor.hash, Number(anchor.dataset.top ?? 0));
	}
	function beforeUnload(event: BeforeUnloadEvent) {
		editor?.flushBackup();
		leave();
		writeTrail(browser.sessionStorage, trail);
		if (editor?.needsConfirmation || hasUnsaved()) {
			event.preventDefault();
			event.returnValue = true;
		}
	}
	async function refreshSession() {
		const session = await api.session();
		if (session.authenticated) {
			readerOrigin = session.readerOrigin;
			enter();
		} else if (!lapsed) expire();
	}
	function check() {
		return auth.run(refreshSession);
	}
	/** 回到这个标签页：别处可能已经登录、退出，或改动了内容。 */
	function wake() {
		if (lapsed) void check();
		else if (authenticated) void summary.load();
	}
	return {
		api,
		auth,
		summary,
		deploy,
		go,
		click,
		pop,
		beforeUnload,
		check,
		wake,
		get route() {
			return route;
		},
		get version() {
			return version;
		},
		/** 这一页该从哪里看起：返回时是离开时滚到的位置，新到的一页是顶端。 */
		get top() {
			return trail.tops[index] ?? 0;
		},
		/** 最近看的文章列表。链接上带 data-top，点过去就落在离开时的位置。 */
		get list() {
			return trail.list;
		},
		query: () => new URLSearchParams(location.search),
		/** 把眼前的筛选与页码记进这一页的地址；不多出一条历史，页面也不重来。 */
		annotate(query: URLSearchParams) {
			const search = query.size ? `?${query}` : '';
			if (search !== location.search) replace(location.pathname + search + location.hash, false);
		},
		get authenticated() {
			return authenticated;
		},
		/** 登录过期、正等着重新输入密码。 */
		get expired() {
			return lapsed === 'asking';
		},
		/** 先关上登录框，接着看、接着写。 */
		postpone() {
			lapsed = 'later';
			password = '';
			auth.error = null;
		},
		get readerOrigin() {
			return readerOrigin;
		},
		get password() {
			return password;
		},
		set password(value) {
			password = value;
		},
		start() {
			// 内容都是后取的，浏览器自己放不准位置。
			history.scrollRestoration = 'manual';
			// 从地址栏新打开的一页没有序号，又从头数起，别落到这个标签页最早那一页停下的地方。
			if (!history.state) delete trail.tops[index];
			history.replaceState({ index }, '', address());
			return check();
		},
		login: () =>
			auth.run(async () => {
				try {
					if ((await api.login({ password })).authenticated) await refreshSession();
				} finally {
					password = '';
				}
			}),
		logout() {
			if (!canLeave()) return;
			return auth.run(async () => {
				await api.logout();
				authenticated = false;
				lapsed = null;
				readerOrigin = null;
				replace(paths.login);
			});
		},
		openEditor() {
			const model = postEditor(api, route.id ?? null, {
				created: (id) => replace(editPath(id), false),
				counted: () => void summary.load(),
			});
			editor = model;
			browser.addEventListener('storage', model.onStorage);
			return {
				model,
				async load() {
					if ((await model.load()) && route.page === 'revisions') {
						await model.listRevisions();
						if (route.revisionId) await model.view(route.revisionId);
					}
				},
				close() {
					browser.removeEventListener('storage', model.onStorage);
					if (editor === model) editor = null;
					model.dispose();
				},
			};
		},
	};
}
