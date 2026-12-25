import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { buildPath, exportSnapshotSchema } from '@bakablog/contract';
import { buildFetch } from '@bakablog/design/build-fetch';
import { dark, light } from '@bakablog/design/code-theme';
import { buildFixture } from '../fixtures/build.ts';
import { publications } from '../src/data/publications.ts';
import { prepareContent } from '../src/data/render.ts';
import { urls } from '../src/data/urls.ts';
import { createData } from '../src/data/views.ts';
import { publishAvatars } from './avatars.ts';
import { configuredCms } from './cms.ts';
import { cache, output, save } from './files.ts';
import { publishImages } from './images.ts';
import { publishCards } from './share.ts';

const reasons: Record<number, string> = {
	401: 'CMS_TOKEN 抄错了、已经到期或被吊销',
	403: 'CMS_TOKEN 没有「构建前台」权限，请到后台新建一枚带这项权限的',
};

async function fromCms(base: string, token?: string) {
	if (!token) throw new Error('配置了 CMS_URL 时还需要 CMS_TOKEN，用只带「构建前台」权限的令牌');
	const response = await buildFetch(base + buildPath('exportSnapshot'), {
		headers: { Authorization: `Bearer ${token}` },
	});
	if (!response.ok)
		throw new Error(`拉取内容快照失败：${reasons[response.status] ?? `HTTP ${response.status}`}`);
	return exportSnapshotSchema.parse(await response.json());
}

const cms = configuredCms();
const { CMS_TOKEN, SITE_URL } = process.env;
const snapshot = cms ? await fromCms(cms, CMS_TOKEN) : await buildFixture(join(cache, 'examples'));
await save(join(cache, 'snapshot.json'), JSON.stringify(snapshot));
rmSync(output, { recursive: true, force: true });
for (const path of [urls.icon, urls.touchIcon])
	await save(join(output, path), readFileSync(join(import.meta.dirname, '../public', path)));
const tokens = readFileSync(new URL(import.meta.resolve('@bakablog/design/tokens.css')), 'utf8');
await save(join(output, urls.tokens), tokens);
const records = await publishImages(snapshot, cms);
const content = await prepareContent(
	snapshot,
	records,
	new URL(SITE_URL || 'https://example.com').origin,
	await publishAvatars(snapshot.friends),
	{ light, dark },
);
await save(join(cache, 'content.json'), JSON.stringify(content));
const from = snapshot.submissions?.readerOrigin;
if (from && from !== content.origin)
	console.warn(
		`留言、友链申请和访问统计先不开放：前台地址（SITE_URL）是 ${content.origin}，CMS 只收 ${from}（CMS_READER_ORIGIN）来的`,
	);
const data = createData(content);
for (const [path, text] of publications(data)) await save(join(output, path), text);
await publishCards(data);
console.log(
	`已同步${cms ? '站点' : '示例'}：${data.posts.length} 篇文章，${records.length} 个媒体`,
);
