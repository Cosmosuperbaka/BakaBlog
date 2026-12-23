-- IPv6 一户可能分到 256 个网段，投稿除了按来源，还要按更大的一段合计。
ALTER TABLE submission_receipts ADD COLUMN network_hash TEXT;
CREATE INDEX submission_receipts_network ON submission_receipts(network_hash, received_at)
	WHERE network_hash IS NOT NULL;
