UPDATE posts SET data=json_set(data,'$.commentsEnabled',json('true'));
UPDATE settings SET data=json_set(data,'$.commentsEnabled',json('true'),'$.guestbookEnabled',json('true')) WHERE id='site';

CREATE TABLE comments (
	id TEXT PRIMARY KEY NOT NULL,
	data TEXT NOT NULL,
	source_hash TEXT,
	post_id TEXT GENERATED ALWAYS AS (data->>'postId') STORED REFERENCES posts(id) ON DELETE CASCADE,
	parent_id TEXT GENERATED ALWAYS AS (data->>'parentId') STORED REFERENCES comments(id) ON DELETE CASCADE,
	status TEXT GENERATED ALWAYS AS (data->>'status') STORED
);
CREATE INDEX comments_status ON comments(status);
CREATE INDEX comments_target ON comments(post_id, status);
CREATE INDEX comments_parent ON comments(parent_id);
CREATE INDEX comments_source ON comments(source_hash);

CREATE TRIGGER clear_moderated_comment_source AFTER UPDATE OF data ON comments
WHEN NEW.status<>'pending' AND NEW.source_hash IS NOT NULL
BEGIN
	UPDATE comments SET source_hash=NULL WHERE id=NEW.id;
END;

-- 独立保存最近一天的接收记录，审核和删除都不返还额度。
CREATE TABLE comment_receipts (source_hash TEXT NOT NULL, fingerprint TEXT NOT NULL, received_at INTEGER NOT NULL);
CREATE INDEX comment_receipts_source ON comment_receipts(source_hash,received_at);
CREATE INDEX comment_receipts_expiry ON comment_receipts(received_at);
