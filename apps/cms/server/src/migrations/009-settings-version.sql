-- 三份设置也带上写入序号，两个页面同时开着时不再互相盖掉。
UPDATE settings SET data=json_set(data,'$.version',1);
UPDATE writing_guide SET data=json_set(data,'$.version',1);
UPDATE deploy_settings SET data=json_set(data,'$.version',1);
