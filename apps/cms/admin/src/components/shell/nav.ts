import type { paths } from '../../lib/admin.svelte.ts';

export type Screen = Exclude<keyof typeof paths, 'login'>;

/** 每个页面的名字：设置下的各页显示在页签上，其余的就是页题。 */
export const titles: Record<Screen, string> = {
	posts: '文章',
	trash: '回收站',
	friends: '友链',
	comments: '留言',
	about: '关于页',
	visits: '访问',
	site: '站点',
	library: '图片',
	tokens: '令牌与 MCP',
	guide: '写作约定',
	deploy: '部署',
	activity: '操作记录',
	backup: '备份',
};

/** 侧栏的六项。回收站归在文章下，设置下的各页归在设置下。 */
export type Section = 'posts' | 'friends' | 'comments' | 'about' | 'visits' | 'settings';
export const sections: { key: Section; label: string; href: Screen }[] = [
	{ key: 'posts', label: '文章', href: 'posts' },
	{ key: 'friends', label: '友链', href: 'friends' },
	{ key: 'comments', label: '留言', href: 'comments' },
	{ key: 'about', label: '关于页', href: 'about' },
	{ key: 'visits', label: '访问', href: 'visits' },
	{ key: 'settings', label: '设置', href: 'site' },
];

export const settingsTabs: Screen[] = [
	'site',
	'library',
	'tokens',
	'guide',
	'deploy',
	'activity',
	'backup',
];

export function sectionOf(screen: Screen): Section {
	if (screen === 'trash') return 'posts';
	if (settingsTabs.includes(screen)) return 'settings';
	return screen as Section;
}
