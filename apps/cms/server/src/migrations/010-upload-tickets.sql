-- Agent 传照片用的短时地址，只存摘要；令牌撤销时一起失效。
CREATE TABLE upload_tickets (
	digest TEXT PRIMARY KEY NOT NULL,
	token_id TEXT NOT NULL REFERENCES tokens(id) ON DELETE CASCADE,
	expires_at INTEGER NOT NULL
);
CREATE INDEX upload_tickets_token ON upload_tickets(token_id);
