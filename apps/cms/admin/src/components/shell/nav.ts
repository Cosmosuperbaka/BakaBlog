import type { LucideIcon } from '@lucide/svelte';
import Archive from '@lucide/svelte/icons/archive';
import BookOpen from '@lucide/svelte/icons/book-open';
import FileText from '@lucide/svelte/icons/file-text';
import History from '@lucide/svelte/icons/history';
import Image from '@lucide/svelte/icons/image';
import Images from '@lucide/svelte/icons/images';
import KeyRound from '@lucide/svelte/icons/key-round';
import LayoutDashboard from '@lucide/svelte/icons/layout-dashboard';
import Link from '@lucide/svelte/icons/link';
import MessageSquare from '@lucide/svelte/icons/message-square';
import NotebookPen from '@lucide/svelte/icons/notebook-pen';
import PanelsTopLeft from '@lucide/svelte/icons/panels-top-left';
import Rocket from '@lucide/svelte/icons/rocket';
import Settings from '@lucide/svelte/icons/settings';
import Settings2 from '@lucide/svelte/icons/settings-2';
import Shapes from '@lucide/svelte/icons/shapes';
import Tag from '@lucide/svelte/icons/tag';
import Trash2 from '@lucide/svelte/icons/trash-2';
import type { paths } from '../../lib/admin.svelte.ts';

export type Screen = Exclude<keyof typeof paths, 'login'>;

/** 每个页面在导航与页头上的名字。 */
export const titles: Record<Screen, string> = {
	dashboard: '概览',
	posts: '文章',
	trash: '回收站',
	notes: '短记',
	albums: '相册',
	projects: '作品',
	pages: '页面',
	comments: '留言',
	friends: '友链',
	library: '媒体库',
	tags: '标签',
	site: '站点设置',
	deploy: '部署',
	deploySettings: '部署设置',
	guide: '写作约定',
	tokens: '令牌与 MCP',
	activity: '操作记录',
	backup: '备份',
};

export const groups: { label: string; items: { key: Screen; icon: LucideIcon }[] }[] = [
	{
		label: '写作',
		items: [
			{ key: 'dashboard', icon: LayoutDashboard },
			{ key: 'posts', icon: FileText },
			{ key: 'notes', icon: NotebookPen },
			{ key: 'albums', icon: Images },
			{ key: 'projects', icon: Shapes },
			{ key: 'pages', icon: PanelsTopLeft },
			{ key: 'trash', icon: Trash2 },
		],
	},
	{
		label: '读者',
		items: [
			{ key: 'comments', icon: MessageSquare },
			{ key: 'friends', icon: Link },
		],
	},
	{
		label: '资料',
		items: [
			{ key: 'library', icon: Image },
			{ key: 'tags', icon: Tag },
		],
	},
	{
		label: '站点',
		items: [
			{ key: 'site', icon: Settings },
			{ key: 'deploy', icon: Rocket },
			{ key: 'deploySettings', icon: Settings2 },
			{ key: 'guide', icon: BookOpen },
			{ key: 'tokens', icon: KeyRound },
			{ key: 'activity', icon: History },
			{ key: 'backup', icon: Archive },
		],
	},
];
