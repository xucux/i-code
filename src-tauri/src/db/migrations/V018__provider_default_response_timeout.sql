-- 供应商默认响应超时统一调整为 3600000ms（1 小时）
--
-- 历史数据：将已保存的 timeout_json 中的 response 字段统一改为 3600000，
-- 保留各供应商原有的 connection 配置；非法 JSON 或空值保持原样。
UPDATE providers
SET timeout_json = json_set(timeout_json, '$.response', 3600000)
WHERE timeout_json IS NOT NULL
  AND json_valid(timeout_json) = 1;
