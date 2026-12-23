import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import type { Server } from 'node:http';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { configuration } from './config.ts';
import { shutdown } from './shutdown.ts';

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
const server = serve({ fetch: app.fetch, port }) as Server;
let stopping = false;
function stop() {
	if (stopping) return;
	stopping = true;
	void shutdown(server, async () => {
		await app.close();
		db.close();
	});
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
