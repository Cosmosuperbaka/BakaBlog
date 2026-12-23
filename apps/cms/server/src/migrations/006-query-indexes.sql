-- 文章列表按更新时间倒着取，统计只看状态与字数，都不必读整篇文章。
CREATE INDEX posts_updated ON posts(data ->> 'updatedAt') WHERE deleted_at IS NULL;
CREATE INDEX posts_words ON posts(status, words) WHERE deleted_at IS NULL;
