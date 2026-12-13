UPDATE notes SET data=json_set(data,'$.version',1);
UPDATE albums SET data=json_set(data,'$.version',1);
UPDATE projects SET data=json_set(data,'$.version',1);
UPDATE friends SET data=json_set(data,'$.version',1);
UPDATE pages SET data=json_set(data,'$.version',1);
