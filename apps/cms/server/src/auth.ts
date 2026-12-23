import { createHash, createHmac } from 'node:crypto';
import type { ApiTokenCreate, RouteAccess } from '@bakablog/contract';
import { apiTokenSchema } from '@bakablog/contract';
import { getConnInfo } from '@hono/node-server/conninfo';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { activity } from './activity.ts';
import { clientAddress, sourceRange } from './client-address.ts';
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
const deviceSeconds = 180 * 24 * 3600;
const attemptWindow = 15 * 60 * 1000;
/** 每个来源、每台登录过的设备各有几次。 */
const attemptLimit = 5;
/** 没登录过的来源合起来有几次，换着地址乱试也有个头。 */
const strangerLimit = 50;

export function permits(actor: Actor, access: Exclude<RouteAccess, 'public'>) {
	return actor.kind === 'session' || (access !== 'session' && actor.record.scopes.includes(access));
}

export function requireAccess(identity: Identity, access: RouteAccess) {
	if (access !== 'public' && !permits(authenticated(identity), access))
		throw new ApiError('forbidden', '此令牌无权执行该操作');
}

export function authentication(deps: Dependencies) {
	const { db, config, randomBytes, newId, now } = deps;
	passwordParts(config.passwordHash);
	const cookie = config.production ? '__Host-bakablog' : 'bakablog';
	const deviceCookie = `${cookie}-device`;
	const cookieOptions = {
		path: '/',
		httpOnly: true,
		sameSite: 'Lax' as const,
		secure: config.production,
	};
	/** 会话与设备的摘要掺进口令散列：换了口令，或重新生成一次散列，各处都要重新登录。 */
	const sealed = (value: string) =>
		createHmac('sha256', config.passwordHash).update(value).digest('hex');
	const origin = new URL(config.origin).origin;
	if (
		!['http:', 'https:'].includes(new URL(config.origin).protocol) ||
		(config.production && !origin.startsWith('https://'))
	)
		throw new Error('管理界面来源配置有误');

	function session(c: Context): Identity {
		const value = getCookie(c, cookie);
		if (value) {
			const key = sealed(value);
			if (
				db
					.prepare('SELECT 1 FROM sessions WHERE digest=? AND expires_at>?')
					.get(key, now().getTime())
			)
				return { kind: 'session', digest: key, name: '管理界面' };
		}
		return { kind: 'guest' };
	}

	/** 登录过的设备有自己的次数：别人把陌生来源的次数用完时，站主常用的浏览器照样进得去。 */
	function knownDevice(c: Context, time: number) {
		const value = getCookie(c, deviceCookie);
		if (!value) return;
		const row = db
			.prepare('SELECT 1 FROM login_devices WHERE digest=? AND expires_at>?')
			.get(sealed(value), time);
		return row && value;
	}
	/** 代理层数填错时取不到来源，退回直连的那一方，不能因此谁都登录不了。 */
	function source(c: Context) {
		try {
			return sourceRange(clientAddress(c, config.trustedProxyHops ?? 0)).household;
		} catch {
			return getConnInfo(c).remote.address ?? '';
		}
	}
	// 校验一次要占一大块内存，排队一个个来，免得有人同时乱试时拖垮整个服务。
	let turn: Promise<unknown> = Promise.resolve();
	function verify(password: string) {
		const result = turn.then(() => verifyPassword(password, config.passwordHash));
		turn = result.catch(() => {});
		return result;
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
			const device = knownDevice(c, time);
			const bucket = digest(device ?? source(c));
			const cutoff = time - attemptWindow;
			function checkLimit(where: string, value: string | number, limit: number) {
				// 从新到旧数到上限的那一次，等它过了窗口就又空出一次。
				const row = db
					.prepare(`SELECT attempted_at AS at FROM login_attempts
						WHERE ${where} AND attempted_at>? ORDER BY attempted_at DESC LIMIT 1 OFFSET ?`)
					.get(value, cutoff, limit - 1);
				if (!row) return;
				const seconds = Math.ceil((Number(row.at) - cutoff) / 1000);
				const error = new ApiError(
					'rate_limited',
					`登录暂时锁住了，请 ${Math.ceil(seconds / 60)} 分钟后再试`,
				);
				error.retryAfter = seconds;
				throw error;
			}
			function checkLimits() {
				checkLimit('bucket=?', bucket, attemptLimit);
				if (!device) checkLimit('stranger=?', 1, strangerLimit);
			}
			// 先占用一次尝试，避免并发密码校验绕过次数限制。已经锁住的不必等写锁。
			checkLimits();
			const attempt = transaction(db, () => {
				checkLimits();
				db.prepare('DELETE FROM login_attempts WHERE attempted_at<=?').run(cutoff);
				return db
					.prepare('INSERT INTO login_attempts(bucket,stranger,attempted_at) VALUES(?,?,?)')
					.run(bucket, Number(!device), time).lastInsertRowid;
			});
			if (!(await verify(password))) {
				transaction(db, () => activity(deps, 'auth.login_failed', '未知'));
				throw new ApiError('unauthenticated', '密码错误');
			}
			const value = randomBytes(32).toString('base64url');
			const deviceValue = device ?? randomBytes(32).toString('base64url');
			transaction(db, () => {
				activity(deps, 'auth.login', '管理界面');
				db.prepare('DELETE FROM login_attempts WHERE bucket=? AND id<=?').run(bucket, attempt);
				db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(now().getTime());
				db.prepare('INSERT INTO sessions VALUES(?,?)').run(
					sealed(value),
					now().getTime() + sessionSeconds * 1000,
				);
				db.prepare('DELETE FROM login_devices WHERE expires_at<=?').run(now().getTime());
				db.prepare(`INSERT INTO login_devices VALUES(?,?)
					ON CONFLICT(digest) DO UPDATE SET expires_at=excluded.expires_at`).run(
					sealed(deviceValue),
					now().getTime() + deviceSeconds * 1000,
				);
			});
			setCookie(c, cookie, value, { ...cookieOptions, maxAge: sessionSeconds });
			setCookie(c, deviceCookie, deviceValue, { ...cookieOptions, maxAge: deviceSeconds });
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
