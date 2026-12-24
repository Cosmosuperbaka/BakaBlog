-- 访问统计：打开一次页面记一行。页面、来路与设备各只写一份，行里只放编号，报表一趟扫得完。
CREATE TABLE visit_pages (
	id INTEGER PRIMARY KEY, page TEXT NOT NULL,
	post_id TEXT REFERENCES posts(id) ON DELETE SET NULL, path TEXT
);
CREATE INDEX visit_pages_key ON visit_pages(post_id, page, path);
CREATE TABLE visit_referrers (id INTEGER PRIMARY KEY, source TEXT NOT NULL, link TEXT);
CREATE INDEX visit_referrers_key ON visit_referrers(source, link);
CREATE TABLE visit_clients (
	id INTEGER PRIMARY KEY, device TEXT NOT NULL, browser TEXT NOT NULL, system TEXT NOT NULL
);
-- day 是站点时区的日期，从 1970-01-01 数起的第几天。
CREATE TABLE visits (
	id TEXT PRIMARY KEY NOT NULL,
	day INTEGER NOT NULL, hour INTEGER NOT NULL, at INTEGER NOT NULL, visitor INTEGER NOT NULL,
	page INTEGER NOT NULL REFERENCES visit_pages(id),
	referrer INTEGER NOT NULL REFERENCES visit_referrers(id),
	client INTEGER NOT NULL REFERENCES visit_clients(id),
	seconds INTEGER NOT NULL DEFAULT 0, depth INTEGER NOT NULL DEFAULT 0
);
-- 同一天同一位访客的行挨在一起，数人数不必另外去重。
CREATE INDEX visits_report ON visits(day, visitor, hour, page, referrer, client, seconds, depth);
-- 读者打开旧地址时要找是哪一篇。索引里只有改过网址的文章，不必把每一篇的正文都翻开。
CREATE INDEX posts_former ON posts(data->'$.previousSlugs') WHERE data->'$.previousSlugs'<>'[]';

-- 原来填的是站外统计服务的脚本，换成一个开关。前台要重建才会跟上，所以记作未同步；新库此时还没有站点设置。
UPDATE settings SET data=json_set(data,'$.analytics',json('true')) WHERE id='site';
UPDATE deploy_progress SET generation=generation+1 WHERE EXISTS (SELECT 1 FROM settings WHERE id='site');
INSERT INTO pending_changes(kind,object_id,generation)
SELECT 'settings','',generation FROM deploy_progress WHERE EXISTS (SELECT 1 FROM settings WHERE id='site')
ON CONFLICT(kind,object_id) DO UPDATE SET generation=excluded.generation;
