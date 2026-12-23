import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { configuration } from './config.ts';

const { env } = process;
const dataDir = resolve(env.CMS_DATA_DIR ?? 'data');
mkdirSync(dataDir, { recursive: true });
const port = Number(env.PORT || 3000);
const config = configuration(env, port);
const db = new DatabaseSync(join(dataDir, 'cms.sqlite'));
const app = createApp({
	fetch,
	db,
	mediaDir: join(dataDir, 'media'),
	now: () => new Date(),
	newId: randomUUID,
	randomBytes,
	config,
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
