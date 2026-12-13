import type { AdminComment } from '@bakablog/contract';
import { untrack } from 'svelte';
import type { Client } from '../../lib/api.ts';

/**
 * 留言只带文章 ID，列表里要显示文章标题、被回复者的昵称，这里在页面内补齐：
 * 文章标题一次读全（每页最多 100 篇，翻到读完为止），被回复的那条不在当前页时单独去读。
 * 补不到的静默留空，界面退回到「某篇文章」「上一条留言」的说法，不阻塞审核。
 */
export function commentContext(api: Client) {
	let titles = $state.raw<Record<string, string>>({});
	let parents = $state.raw<Record<string, string>>({});
	let posts = $state.raw<{ value: string; label: string }[]>([]);
	// 读过的父留言不再重读；这个集合只在函数里用，不触发界面更新。
	const asked = new Set<string>();

	async function loadPosts() {
		const items: { id: string; title: string }[] = [];
		for (let offset = 0; ; offset += 100) {
			const page = await api.postList({ limit: 100, offset });
			items.push(...page.items);
			if (items.length >= page.total || page.items.length === 0) break;
		}
		titles = Object.fromEntries(items.map(({ id, title }) => [id, title]));
		posts = items.map(({ id, title }) => ({ value: id, label: title || '（无标题）' }));
	}

	/** 当前页里出现、但不在页内的父留言：按所属文章（或留言板）各读一次。 */
	async function loadParents(items: AdminComment[]) {
		const known = new Map(items.map((item) => [item.id, item.nickname]));
		const missing = items.filter(
			(item) => item.parentId && !known.has(item.parentId) && !asked.has(item.parentId),
		);
		for (const item of missing) if (item.parentId) asked.add(item.parentId);
		const wanted = new Set(missing.map((item) => item.parentId));
		const scopes = new Set(missing.map((item) => item.postId));
		const found: Record<string, string> = {};
		for (const postId of scopes) {
			const page = await api.commentList(
				postId ? { postId, limit: 100 } : { guestbook: 'true', limit: 100 },
			);
			for (const item of page.items) if (wanted.has(item.id)) found[item.id] = item.nickname;
		}
		if (Object.keys(found).length > 0) parents = { ...untrack(() => parents), ...found };
	}

	return {
		get titles() {
			return titles;
		},
		get posts() {
			return posts;
		},
		get parents() {
			return parents;
		},
		loadPosts: () => loadPosts().catch(() => {}),
		loadParents: (items: AdminComment[]) => loadParents(items).catch(() => {}),
	};
}
