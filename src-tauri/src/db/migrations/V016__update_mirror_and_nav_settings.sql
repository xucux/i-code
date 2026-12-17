-- 更新检查镜像源 + 左侧导航「视觉生成」显示开关
--
-- 1) update_mirror_enabled：是否通过镜像源检查/下载更新（默认开启）
-- 2) update_mirror_url：镜像源前缀地址（默认 https://gh-proxy.org/）
-- 3) show_vision_nav：是否在左侧导航栏展示「视觉生成」入口（默认展示）
ALTER TABLE app_settings ADD COLUMN update_mirror_enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE app_settings ADD COLUMN update_mirror_url TEXT NOT NULL DEFAULT 'https://gh-proxy.org/';
ALTER TABLE app_settings ADD COLUMN show_vision_nav INTEGER NOT NULL DEFAULT 1;
