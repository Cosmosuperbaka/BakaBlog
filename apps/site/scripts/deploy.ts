import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { publish } from './esa.ts';
import { dist } from './files.ts';

/** 每个 Pages 项目最多放这么多文件。 */
const limit = 2000;

const { ESA_ACCESS_KEY_ID: id, ESA_ACCESS_KEY_SECRET: secret, ESA_PROJECT: project } = process.env;
if (!id || !secret || !project)
	throw new Error('请配置 ESA_PROJECT、ESA_ACCESS_KEY_ID 与 ESA_ACCESS_KEY_SECRET');

const files = Object.fromEntries(
	readdirSync(dist, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => join(entry.parentPath, entry.name))
		.map((path) => [
			path.slice(dist.length + 1).replaceAll('\\', '/'),
			new Uint8Array(readFileSync(path)),
		]),
);
const count = Object.keys(files).length;
if (count > limit * 0.9)
	console.log(`::warning::产物有 ${count} 个文件，平台最多放 ${limit} 个，快满了`);

const version = await publish(project, files, {
	key: { id, secret },
	note: process.env.GITHUB_SHA?.slice(0, 7) ?? '',
	fetch,
	wait: (seconds) => sleep(seconds * 1000),
	log: console.log,
});
console.log(`已发布 ${count} 个文件，版本 ${version}`);
