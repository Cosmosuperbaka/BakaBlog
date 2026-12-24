import { expect, it } from 'vitest';
import type { PostItem } from '../src/data/render.ts';
import type { SiteData } from '../src/data/views.ts';
import { drawCard } from './card.ts';

type Tree = ReturnType<typeof drawCard>['tree'];
/** 图上从上到下的字。 */
const texts = (node: Tree | string): string[] =>
	typeof node === 'string' ? [node] : node.props.children.flatMap(texts);

it.each([
	['有整句就收在句末', `${'早'.repeat(40)}。${'晚'.repeat(40)}`, `${'早'.repeat(40)}。`],
	['没有就收在停顿处', `${'早'.repeat(30)}，${'晚'.repeat(60)}`, `${'早'.repeat(30)}…`],
	['放得下就不动', '船还没开，帽子先走了。', '船还没开，帽子先走了。'],
])('分享图上的摘要%s，题名不切断单词', (_, summary, shown) => {
	const site = { title: '纸页' } as SiteData['site'];
	const title = `${'灯'.repeat(34)} typesetting`;
	const post = { title, summary, category: '随笔', dateText: '2026 年 1 月 2 日' } as PostItem;
	expect(texts(drawCard(site, post).tree)).toEqual([
		'纸页',
		'随笔',
		`${'灯'.repeat(34)}…`,
		shown,
		'2026 年 1 月 2 日',
	]);
});
