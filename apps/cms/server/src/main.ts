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
	fetch,
	db,
	mediaDir: join(dataDir, 'media'),
	now: () => new Date(),
	newId: randomUUID,
	randomBytes,
	config: {
		...(env.CMS_READER_ORIGIN && { readerOrigin: env.CMS_READER_ORIGIN }),
		...(env.CMS_COMMENT_HASH_KEY && { commentHashKey: env.CMS_COMMENT_HASH_KEY }),
		trustedProxyHops: Number(env.CMS_TRUSTED_PROXY_HOPS ?? 0),
		commentLimit10m: Number(env.CMS_COMMENT_LIMIT_10M ?? 3),
		commentLimitDay: Number(env.CMS_COMMENT_LIMIT_DAY ?? 20),
		commentPendingLimit: Number(env.CMS_COMMENT_PENDING_LIMIT ?? 500),
		passwordHash: env.CMS_PASSWORD_HASH,
		origin: env.CMS_ORIGIN ?? `http://localhost:${port}`,
		production,
		hookOrigins: (env.CMS_DEPLOY_HOOK_ORIGINS ?? '')
			.split(',')
			.map((s) => s.trim())
			.filter(Boolean),
		...(env.CMS_ADMIN_DIST && { staticDir: env.CMS_ADMIN_DIST }),
		...(env.CMS_MAX_UPLOAD_BYTES && { maxUploadBytes: Number(env.CMS_MAX_UPLOAD_BYTES) }),
	},
});
const server = serve({ fetch: app.fetch, port });
let stopping = false;
function shutdown() {
	if (stopping) return;
	stopping = true;
	server.close(async () => {
		await app.close();
		db.close();
	});
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
