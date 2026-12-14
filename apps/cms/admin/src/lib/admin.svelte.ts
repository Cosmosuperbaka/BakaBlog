import { createClient, type Transport } from './api.ts';
import { pendingCount } from './comments.svelte.ts';
import { hasUnsaved, leaveMessage } from './leave-guard.svelte.ts';
import { postEditor } from './post-editor.svelte.ts';
import { Task } from './state.svelte.ts';

export const paths = {
	dashboard: '/',
	posts: '/posts',
	trash: '/trash',
	notes: '/notes',
	albums: '/albums',
	projects: '/projects',
	friends: '/friends',
	pages: '/pages',
	tags: '/tags',
	library: '/library',
	comments: '/comments',
	site: '/settings',
	deploySettings: '/settings/deploy',
	guide: '/guide',
	tokens: '/tokens',
	deploy: '/deploy',
	activity: '/activity',
	backup: '/backup',
	login: '/login',
};

export const editPath = (id: string | null) =>
	`${paths.posts}/${id ? encodeURIComponent(id) : 'new'}`;
export const revisionPath = (id: string, revisionId?: string) =>
	`${editPath(id)}/revisions${revisionId ? `/${encodeURIComponent(revisionId)}` : ''}`;

type Route = {
	page: keyof typeof paths | 'edit' | 'revisions' | 'missing';
	id?: string;
	revisionId?: string;
};
export function match(path: string): Route {
	const clean = path.replace(/\/+$/, '') || '/';
	for (const page of Object.keys(paths) as (keyof typeof paths)[]) {
		if (clean === paths[page]) return { page };
	}
	const parts = /^\/posts\/([^/]+)(?:\/(revisions)(?:\/([^/]+))?)?$/.exec(clean);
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
	let editor: ReturnType<typeof postEditor> | null = null;
	let retained: ReturnType<typeof postEditor> | null = null;
	let retainedPath = '';
	const api = createClient({ ...(transport && { fetch: transport }), onExpired: expire });
	const badge = pendingCount(api);

	function sync(remount = true) {
		route = match(location.pathname);
		if (remount) version++;
	}
	function replace(path: string, remount = true) {
		history.replaceState({ index }, '', path);
		sync(remount);
	}
	function expire() {
		if (authenticated && editor?.needsConfirmation) {
			retained = editor;
			retainedPath = address();
			editor.pause();
		}
		authenticated = false;
		readerOrigin = null;
		if (match(location.pathname).page !== 'login')
			replace(`${paths.login}?next=${encodeURIComponent(address())}`);
	}
	function enter() {
		authenticated = true;
		if (route.page === 'login') {
			const next = new URLSearchParams(location.search).get('next');
			const target = next && /^\/(?![\\/])/.test(next) ? new URL(next, location.origin) : null;
			replace(
				target && target.origin === location.origin && match(target.pathname).page !== 'login'
					? target.pathname + target.search + target.hash
					: paths.dashboard,
			);
		}
		if (retained && address() !== retainedPath) {
			retained.dispose();
			retained = null;
		}
		void badge.load();
	}
	function canLeave() {
		if (editor?.needsConfirmation) return browser.confirm('文章尚未保存或正在操作，确定离开？');
		return !hasUnsaved() || browser.confirm(leaveMessage);
	}
	function go(path: string) {
		if (address() === path || !canLeave()) return;
		history.pushState({ index: ++index }, '', path);
		sync();
	}
	function pop() {
		const next = history.state?.index ?? 0;
		if (next === index) return;
		if (!canLeave()) {
			history.go(index - next);
			return;
		}
		index = next;
		sync();
		if (authenticated === false) expire();
		else if (authenticated && route.page === 'login') enter();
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
		go(anchor.pathname + anchor.search + anchor.hash);
	}
	function beforeUnload(event: BeforeUnloadEvent) {
		editor?.flushBackup();
		if (editor?.needsConfirmation || retained?.needsConfirmation || hasUnsaved()) {
			event.preventDefault();
			event.returnValue = true;
		}
	}
	async function refreshSession() {
		const session = await api.session();
		if (session.authenticated) {
			readerOrigin = session.readerOrigin;
			enter();
		} else expire();
	}
	function check() {
		return auth.run(refreshSession);
	}
	return {
		api,
		auth,
		badge,
		go,
		click,
		pop,
		beforeUnload,
		check,
		get route() {
			return route;
		},
		get version() {
			return version;
		},
		get authenticated() {
			return authenticated;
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
				readerOrigin = null;
				replace(paths.login);
			});
		},
		openEditor() {
			const resume = retained && retainedPath === address() ? retained : null;
			const model =
				resume ?? postEditor(api, route.id ?? null, (id) => replace(editPath(id), false));
			editor = model;
			retained = null;
			browser.addEventListener('storage', model.onStorage);
			return {
				model,
				async load() {
					if (resume) {
						model.resume();
						return;
					}
					if ((await model.load()) && route.page === 'revisions') {
						await model.listRevisions();
						if (route.revisionId) await model.view(route.revisionId);
					}
				},
				close() {
					browser.removeEventListener('storage', model.onStorage);
					if (editor === model) editor = null;
					if (retained !== model) model.dispose();
				},
			};
		},
	};
}
