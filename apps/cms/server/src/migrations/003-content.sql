UPDATE posts SET data=json_set(data,
 '$.canonicalUrl',NULL,'$.scheduledAt',NULL,'$.deletedAt',NULL,
 '$.contentUpdatedAt',data->>'updatedAt','$.previousSlugs',json_array());
ALTER TABLE posts ADD COLUMN deleted_at TEXT GENERATED ALWAYS AS (data->>'deletedAt');
ALTER TABLE posts ADD COLUMN scheduled_at TEXT GENERATED ALWAYS AS (data->>'scheduledAt');
ALTER TABLE posts ADD COLUMN schedule_actor TEXT;
ALTER TABLE posts ADD COLUMN words INTEGER NOT NULL DEFAULT 0;
CREATE INDEX posts_schedule ON posts(scheduled_at) WHERE scheduled_at IS NOT NULL;
CREATE INDEX posts_trash ON posts(deleted_at) WHERE deleted_at IS NOT NULL;

UPDATE settings SET data=json_set(data,'$.timezone','Asia/Shanghai',
 '$.footer',json_object('icp','','police','','since',NULL,'note',''),
 '$.license','cc-by-nc-sa','$.analytics',NULL,
 '$.verification',json_object('google','','bing','','baidu','')) WHERE id='site';
UPDATE pages SET id=lower(hex(randomblob(16)));
UPDATE pages SET data=json_set(json_remove(data,'$.key'),'$.id',id,'$.slug','about',
 '$.showInNav',json('true'),'$.sort',0,'$.createdAt',data->>'updatedAt');
CREATE UNIQUE INDEX pages_slug ON pages(data->>'slug');
CREATE TABLE albums (
 id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL,
 slug TEXT GENERATED ALWAYS AS (data->>'slug') STORED UNIQUE,
 status TEXT GENERATED ALWAYS AS (data->>'status') STORED
);
CREATE TABLE projects (id TEXT PRIMARY KEY NOT NULL,data TEXT NOT NULL);
CREATE TABLE writing_guide (id TEXT PRIMARY KEY NOT NULL,data TEXT NOT NULL);
INSERT INTO writing_guide VALUES('guide','{"conventions":""}');
CREATE TABLE activity (id TEXT PRIMARY KEY NOT NULL,data TEXT NOT NULL);
