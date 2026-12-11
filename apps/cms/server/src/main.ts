import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { serve } from '@hono/node-server';
import { createApp } from './app.ts';

const { env } = process;
const dataDir = resolve(env.CMS_DATA_DIR ?? 'data');
mkdirSync(dataDir, { recursive: true });
const port = Number(env.PORT ?? 3000);
const production = env.NODE_ENV === 'production';
if (!env.CMS_PASSWORD_HASH || (production && !env.CMS_ORIGIN))
	throw new Error('请配置管理员密码哈希及生产管理界面来源');
const db = new DatabaseSync(join(dataDir, 'cms.sqlite'));
const app = createApp({
	db,
	mediaDir: join(dataDir, 'media'),
	now: () => new Date(),
	newId: randomUUID,
	randomBytes,
	config: {
		passwordHash: env.CMS_PASSWORD_HASH,
		origin: env.CMS_ORIGIN ?? `http://localhost:${port}`,
		production,
		...(env.CMS_MAX_UPLOAD_BYTES && { maxUploadBytes: Number(env.CMS_MAX_UPLOAD_BYTES) }),
	},
});
serve({ fetch: app.fetch, port });
