-- 更新源配置 + 左侧导航「社区」入口显示开关
--
-- 1) update_source：更新来源（'github' 直连 GitHub / 'mirror' 走镜像源）
-- 2) update_proxy_url：GitHub 源的独立更新加速代理（http/socks URL，空=直连；不受全局代理影响）
-- 3) show_community_nav：是否在左侧导航栏展示「社区」入口（默认展示）
-- 说明：镜像源请求强制直连，不受任何代理（全局代理 / 更新代理）影响。
ALTER TABLE app_settings ADD COLUMN update_source TEXT NOT NULL DEFAULT 'mirror';
ALTER TABLE app_settings ADD COLUMN update_proxy_url TEXT NOT NULL DEFAULT '';
ALTER TABLE app_settings ADD COLUMN show_community_nav INTEGER NOT NULL DEFAULT 1;

-- 兼容旧配置：原 update_mirror_enabled=0 表示关闭镜像（即使用 GitHub 源）
UPDATE app_settings
SET update_source = CASE WHEN update_mirror_enabled = 0 THEN 'github' ELSE 'mirror' END
WHERE id = 'default';
