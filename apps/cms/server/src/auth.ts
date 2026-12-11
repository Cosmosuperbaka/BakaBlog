import { createHash } from 'node:crypto';
import type { ApiTokenCreate, RouteAccess } from '@bakablog/contract';
import { apiTokenSchema } from '@bakablog/contract';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { activity } from './activity.ts';
import { transaction } from './db.ts';
import type { Dependencies } from './deps.ts';
import { ApiError, missing } from './errors.ts';
import { passwordParts, verifyPassword } from './password.ts';

export type Identity =
	| { kind: 'guest' }
	| { kind: 'session'; digest: string; name: string }
	| { kind: 'token'; record: ReturnType<typeof apiTokenSchema.parse>; name: string };

export type Actor = Exclude<Identity, { kind: 'guest' }>;

export function authenticated(identity: Identity): Actor {
	if (identity.kind === 'guest') throw new ApiError('unauthenticated', '请先登录或提供令牌');
	return identity;
}

const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const sessionSeconds = 7 * 24 * 3600;
const attemptWindow = 15 * 60 * 1000;

export function requireAccess(identity: Identity, access: RouteAccess) {
	if (access === 'public') return;
	const actor = authenticated(identity);
	if (actor.kind === 'token' && (access === 'session' || !actor.record.scopes.includes(access)))
		throw new ApiError('forbidden', '此令牌无权执行该操作');
}

export function authentication(deps: Dependencies) {
	const { db, config, randomBytes, newId, now } = deps;
	passwordParts(config.passwordHash);
	const cookie = config.production ? '__Host-bakablog' : 'bakablog';
	const cookieOptions = {
		path: '/',
		httpOnly: true,
		sameSite: 'Lax' as const,
		secure: config.production,
	};
	const origin = new URL(config.origin).origin;
	if (
		!['http:', 'https:'].includes(new URL(config.origin).protocol) ||
		(config.production && !origin.startsWith('https://'))
	)
		throw new Error('管理界面来源配置有误');

	function session(c: Context): Identity {
		const value = getCookie(c, cookie);
		if (value) {
			const key = digest(value);
			if (
				db
					.prepare('SELECT 1 FROM sessions WHERE digest=? AND expires_at>?')
					.get(key, now().getTime())
			)
				return { kind: 'session', digest: key, name: '管理界面' };
		}
		return { kind: 'guest' };
	}

	return {
		session,
		verifyOrigin(c: Context) {
			if (c.req.header('Origin') !== origin)
				throw new ApiError('forbidden', '请求来源与管理界面不符');
		},
		identity(c: Context): Identity {
			const header = c.req.header('Authorization');
			if (header === undefined) return session(c);
			const match = /^Bearer (bb_[a-zA-Z0-9_-]+)$/i.exec(header);
			const row =
				match?.[1] && db.prepare('SELECT data FROM tokens WHERE digest=?').get(digest(match[1]));
			if (!row) throw new ApiError('unauthenticated', '令牌无效');
			const record = apiTokenSchema.parse(JSON.parse(String(row.data)));
			const time = now();
			if (record.expiresAt && Date.parse(record.expiresAt) <= time.getTime())
				throw new ApiError('unauthenticated', '令牌已过期');
			record.lastUsedAt = time.toISOString();
			db.prepare('UPDATE tokens SET data=? WHERE id=?').run(JSON.stringify(record), record.id);
			return { kind: 'token', record, name: record.name };
		},
		async login(c: Context, password: string) {
			const time = now().getTime();
			// 先占用一次尝试，避免并发密码校验绕过次数限制。单管理员共用一个窗口。
			const cutoff = time - attemptWindow;
			const attempts = db.prepare('SELECT count(*) AS n FROM login_attempts WHERE attempted_at>?');
			function checkLimit() {
				if (Number(attempts.get(cutoff)?.n) >= 5)
					throw new ApiError('rate_limited', '登录尝试过多，请稍后再试');
			}
			checkLimit();
			const attempt = transaction(db, () => {
				checkLimit();
				db.prepare('DELETE FROM login_attempts WHERE attempted_at<=?').run(cutoff);
				return db.prepare('INSERT INTO login_attempts(attempted_at) VALUES(?)').run(time)
					.lastInsertRowid;
			});
			if (!(await verifyPassword(password, config.passwordHash))) {
				transaction(db, () => activity(deps, 'auth.login_failed', '未知'));
				throw new ApiError('unauthenticated', '密码错误');
			}
			const value = randomBytes(32).toString('base64url');
			transaction(db, () => {
				activity(deps, 'auth.login', '管理界面');
				db.prepare('DELETE FROM login_attempts WHERE id<=?').run(attempt);
				db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(now().getTime());
				db.prepare('INSERT INTO sessions VALUES(?,?)').run(
					digest(value),
					now().getTime() + sessionSeconds * 1000,
				);
			});
			setCookie(c, cookie, value, { ...cookieOptions, maxAge: sessionSeconds });
			return { authenticated: true };
		},
		logout(c: Context, identity: Identity) {
			if (identity.kind === 'session')
				db.prepare('DELETE FROM sessions WHERE digest=?').run(identity.digest);
			deleteCookie(c, cookie, cookieOptions);
			return { authenticated: false };
		},
		listTokens() {
			return {
				items: db
					.prepare('SELECT data FROM tokens ORDER BY rowid DESC')
					.all()
					.map((row) => apiTokenSchema.parse(JSON.parse(String(row.data)))),
			};
		},
		createToken(input: ApiTokenCreate, author: string) {
			const token = `bb_${randomBytes(32).toString('base64url')}`;
			const record = apiTokenSchema.parse({
				...input,
				id: newId(),
				prefix: token.slice(0, 12),
				expiresAt: input.expiresAt ?? null,
				createdAt: now().toISOString(),
				lastUsedAt: null,
			});
			db.prepare('INSERT INTO tokens(id,digest,data) VALUES(?,?,?)').run(
				record.id,
				digest(token),
				JSON.stringify(record),
			);
			activity(deps, 'token.create', author, record.name, record.id);
			return { token, record };
		},
		deleteToken(id: string, author: string) {
			const row = db.prepare("SELECT data->>'name' AS name FROM tokens WHERE id=?").get(id);
			if (!row) missing();
			activity(deps, 'token.delete', author, String(row.name), id);
			if (!db.prepare('DELETE FROM tokens WHERE id=?').run(id).changes) missing();
		},
	};
}
