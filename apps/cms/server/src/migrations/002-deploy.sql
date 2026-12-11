CREATE TABLE deploy_settings (id TEXT PRIMARY KEY, data TEXT NOT NULL);
INSERT INTO deploy_settings VALUES ('deploy','{"hookUrl":null,"autoDeploy":false}');
CREATE TABLE deploy_records (id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE deploy_progress (
 id INTEGER PRIMARY KEY CHECK(id=1), generation INTEGER NOT NULL,
 published INTEGER NOT NULL, deployed INTEGER NOT NULL
);
INSERT INTO deploy_progress SELECT 1, count(*), 0, 0 FROM public_changes;
DROP TABLE public_changes;
