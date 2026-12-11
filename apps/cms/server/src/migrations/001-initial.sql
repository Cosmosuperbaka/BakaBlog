CREATE TABLE posts (
	id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL,
	slug TEXT GENERATED ALWAYS AS (data ->> 'slug') STORED UNIQUE,
	status TEXT GENERATED ALWAYS AS (data ->> 'status') STORED,
	deleted_at TEXT GENERATED ALWAYS AS (data ->> 'deletedAt'),
	scheduled_at TEXT GENERATED ALWAYS AS (data ->> 'scheduledAt'),
	words INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX posts_status ON posts(status);
CREATE INDEX posts_schedule ON posts(scheduled_at) WHERE scheduled_at IS NOT NULL;
CREATE INDEX posts_trash ON posts(deleted_at) WHERE deleted_at IS NOT NULL;

CREATE TABLE revisions (
	id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL,
	actor_key TEXT NOT NULL, opened_at INTEGER NOT NULL,
	sealed INTEGER NOT NULL DEFAULT 0, words INTEGER NOT NULL,
	post_id TEXT GENERATED ALWAYS AS (data ->> 'postId') STORED REFERENCES posts(id) ON DELETE CASCADE
);
CREATE INDEX revisions_post ON revisions(post_id);
CREATE TABLE notes (
	id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL,
	status TEXT GENERATED ALWAYS AS (data ->> 'status') STORED
);
CREATE INDEX notes_status ON notes(status);
CREATE TABLE friends (id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL);
CREATE TABLE pages (id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL);
CREATE UNIQUE INDEX pages_slug ON pages(data->>'slug');
CREATE TABLE settings (id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL);
CREATE TABLE media (
	id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL,
	sha256 TEXT GENERATED ALWAYS AS (data ->> 'sha256') STORED UNIQUE
);
CREATE TABLE file_cleanup (id TEXT PRIMARY KEY NOT NULL);
CREATE TABLE sessions (digest TEXT PRIMARY KEY NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE login_attempts (id INTEGER PRIMARY KEY, attempted_at INTEGER NOT NULL);
CREATE TABLE tokens (id TEXT PRIMARY KEY NOT NULL, digest TEXT UNIQUE NOT NULL, data TEXT NOT NULL);

CREATE TABLE albums (
	id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL,
	slug TEXT GENERATED ALWAYS AS (data->>'slug') STORED UNIQUE,
	status TEXT GENERATED ALWAYS AS (data->>'status') STORED
);
CREATE TABLE projects (id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL);
CREATE TABLE writing_guide (id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL);
INSERT INTO writing_guide VALUES('guide','{"conventions":""}');
CREATE TABLE activity (
	id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL,
	login_failure INTEGER GENERATED ALWAYS AS ((data ->> 'action') = 'auth.login_failed')
);
CREATE INDEX activity_login_failure ON activity(login_failure);

CREATE TABLE deploy_settings (id TEXT PRIMARY KEY, data TEXT NOT NULL);
INSERT INTO deploy_settings VALUES ('deploy','{"hookUrl":null,"autoDeploy":false}');
CREATE TABLE deploy_records (id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE deploy_progress (
	id INTEGER PRIMARY KEY CHECK(id=1), generation INTEGER NOT NULL,
	published INTEGER NOT NULL, deployed INTEGER NOT NULL, delivered_publication INTEGER NOT NULL,
	last_actor TEXT, last_trigger TEXT CHECK(last_trigger IN ('publish','schedule'))
);
INSERT INTO deploy_progress VALUES(1,0,0,0,0,NULL,NULL);
