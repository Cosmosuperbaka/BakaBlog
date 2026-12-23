-- 登录次数改按来源与登录过的设备分开算，旧的合计次数不带过来。
DROP TABLE login_attempts;
CREATE TABLE login_attempts (
	id INTEGER PRIMARY KEY, bucket TEXT NOT NULL, stranger INTEGER NOT NULL, attempted_at INTEGER NOT NULL
);
CREATE TABLE login_devices (digest TEXT PRIMARY KEY NOT NULL, expires_at INTEGER NOT NULL);
