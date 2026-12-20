UPDATE posts SET data=json_set(
	json_remove(data,'$.channel','$.series','$.pinned'),
	'$.category',CASE data->>'channel' WHEN 'life' THEN '生活' WHEN 'tech' THEN '技术' END,
	'$.origin',CASE coalesce(
		(SELECT a.data->>'actor' FROM activity a WHERE a.data->>'action'='post.create'
			AND a.data->>'subjectId'=posts.id ORDER BY a.rowid LIMIT 1),
		(SELECT r.data->>'author' FROM revisions r WHERE r.post_id=posts.id ORDER BY r.opened_at,r.rowid LIMIT 1),
		'管理界面'
	) WHEN '管理界面' THEN 'manual' ELSE 'agent' END
);

CREATE TABLE about (id TEXT PRIMARY KEY NOT NULL CHECK(id='about'), data TEXT NOT NULL);
INSERT INTO about SELECT 'about',json_object(
	'version',data->>'version','body',data->>'body','updatedAt',data->>'updatedAt'
) FROM pages WHERE data->>'slug'='about';

DELETE FROM activity WHERE data->>'action' GLOB 'note.*'
	OR data->>'action' GLOB 'album.*' OR data->>'action' GLOB 'project.*'
	OR data->>'action' GLOB 'page.*' OR data->>'action' GLOB 'tag.*';
DROP TABLE pages;
DROP TABLE notes;
DROP TABLE albums;
DROP TABLE projects;

CREATE TABLE friend_applications (id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL);
ALTER TABLE comment_receipts RENAME TO submission_receipts;
DROP INDEX comment_receipts_source;
DROP INDEX comment_receipts_expiry;
CREATE INDEX submission_receipts_source ON submission_receipts(source_hash, received_at);
CREATE INDEX submission_receipts_expiry ON submission_receipts(received_at);

CREATE TABLE pending_changes (
	kind TEXT NOT NULL, object_id TEXT NOT NULL, generation INTEGER NOT NULL,
	PRIMARY KEY(kind,object_id)
);
ALTER TABLE deploy_progress DROP COLUMN deployed;

-- 旧库只记录总进度。登记本次升级改变的公开对象，新库此时尚无站点设置。
UPDATE deploy_progress SET generation=generation+1 WHERE EXISTS (SELECT 1 FROM settings WHERE id='site');
INSERT INTO pending_changes(kind,object_id,generation)
SELECT kind,object_id,generation FROM deploy_progress CROSS JOIN (
	SELECT 'settings' AS kind,'' AS object_id FROM settings WHERE id='site'
	UNION ALL SELECT 'about','' FROM settings WHERE id='site'
	UNION ALL SELECT 'post',id FROM posts WHERE status='published' AND deleted_at IS NULL
);
