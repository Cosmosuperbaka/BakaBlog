<script lang="ts">
import { onMount } from 'svelte';
import Feedback from './components/Feedback.svelte';
import { paths } from './lib/admin.svelte.ts';
import { admin } from './lib/app.ts';
import Activity from './pages/Activity.svelte';
import Albums from './pages/Albums.svelte';
import Backup from './pages/Backup.svelte';
import Comments from './pages/Comments.svelte';
import Dashboard from './pages/Dashboard.svelte';
import Deploy from './pages/Deploy.svelte';
import DeploySettings from './pages/DeploySettings.svelte';
import Friends from './pages/Friends.svelte';
import Guide from './pages/Guide.svelte';
import Login from './pages/Login.svelte';
import Media from './pages/Media.svelte';
import Notes from './pages/Notes.svelte';
import Pages from './pages/Pages.svelte';
import PostEdit from './pages/PostEdit.svelte';
import Posts from './pages/Posts.svelte';
import Projects from './pages/Projects.svelte';
import SiteSettings from './pages/SiteSettings.svelte';
import Tags from './pages/Tags.svelte';
import Tokens from './pages/Tokens.svelte';

const screens = {
	dashboard: ['概览', Dashboard],
	posts: ['文章', Posts],
	trash: ['回收站', Posts],
	notes: ['短记', Notes],
	albums: ['相册', Albums],
	projects: ['作品', Projects],
	friends: ['友链', Friends],
	pages: ['自定义页面', Pages],
	tags: ['标签', Tags],
	library: ['媒体库', Media],
	comments: ['留言', Comments],
	site: ['站点设置', SiteSettings],
	deploySettings: ['部署设置', DeploySettings],
	guide: ['写作约定', Guide],
	tokens: ['令牌', Tokens],
	deploy: ['部署', Deploy],
	activity: ['操作记录', Activity],
	backup: ['备份', Backup],
} as const;
const links = Object.keys(screens) as (keyof typeof screens)[];
const page = $derived(admin.route.page);
onMount(() => {
	void admin.start();
});
</script>

<svelte:document onclick={admin.click} />
<svelte:window onpopstate={admin.pop} onbeforeunload={admin.beforeUnload} onfocus={() => admin.authenticated && admin.badge.load()} />
{#if admin.authenticated === null}
	<Feedback task={admin.auth} />
	{#if admin.auth.error}<button onclick={admin.check}>重新检查会话</button>{/if}
{:else if !admin.authenticated}
	<Login />
{:else}
	<nav>
		{#each links as key}
			<a href={paths[key]}>{screens[key][0]}{key === 'comments' && admin.badge.count !== null ? ` (${admin.badge.count})` : ''}</a>{' '}
		{/each}
		<button onclick={admin.logout} disabled={admin.auth.busy}>退出</button>
	</nav>
	<Feedback task={admin.auth} />
	<Feedback task={admin.badge.task} />
	<main>
		{#key admin.version}
			{#if page === 'edit' || page === 'revisions'}
				<PostEdit />
			{:else if page === 'missing' || page === 'login'}
				<h1>页面不存在</h1>
			{:else}
				{@const Screen = screens[page][1]}
				<h1>{screens[page][0]}</h1>
				<Screen />
			{/if}
		{/key}
	</main>
{/if}
