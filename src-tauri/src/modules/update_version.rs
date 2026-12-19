//! # 版本更新检查
//!
//! 通过 GitHub Releases 的 `latest.json` 检测是否有新版本，
//! 并将结果返回给前端展示更新弹窗。
//!
//! 启动期由 `main.rs` 调用 [`run_update_check_and_emit`] 异步拉取一次，
//! 无论是否有更新（或请求失败）都通过 `update-check-result` 事件推送给前端，
//! 前端据此控制标题栏更新图标的显示与自动关闭。

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Emitter, Manager};

use crate::modules::settings::types::UpdateSource;

/// 更新检查/下载的原始 GitHub 地址前缀
const GITHUB_BASE: &str = "https://github.com/xucux/i-code/releases/latest/download/latest.json";

/// 读取用户配置的更新源设置
///
/// 返回 `(更新来源, 镜像前缀, GitHub 独立更新代理)`：
/// - `update_source`：`github` 或 `mirror`（旧字段 `update_mirror_enabled` 已同步）
/// - `mirror_prefix`：用户配置的镜像前缀地址（归一化为以 `/` 结尾）；
///   空字符串表示**未配置**镜像源（此时检查/下载直接回退 GitHub 源）
/// - `proxy_url`：GitHub 源的独立加速代理（空表示直连）
fn load_update_config(app: &tauri::AppHandle) -> (UpdateSource, String, String) {
    if let Some(state) = app.try_state::<crate::modules::settings::SettingsServiceHandle>() {
        if let Ok(dto) = state.service().get_settings() {
            let raw = dto.update_mirror_url.trim().to_string();
            let prefix = if raw.is_empty() {
                String::new()
            } else if raw.ends_with('/') {
                raw
            } else {
                format!("{raw}/")
            };
            return (
                dto.update_source,
                prefix,
                dto.update_proxy_url.trim().to_string(),
            );
        }
    }
    (UpdateSource::Mirror, String::new(), String::new())
}

/// 解析更新请求的候选地址与客户端构造策略（按优先级排序）
///
/// - `mirror` 源：优先镜像源 `{镜像前缀}{GitHub 原始 URL}`，客户端**强制直连**
///   （`no_proxy()`），不受全局代理或更新代理影响；镜像源未配置或不可用时回退 GitHub；
/// - `github` 源：地址为原始 GitHub URL，若配置了 `update_proxy_url` 则使用该独立
///   加速代理，否则同样强制直连——两种来源都不走全局代理。
///
/// GitHub 源始终作为最后一个兜底候选。
type UpdateCandidate = (String, Option<String>);

fn resolve_update_candidates(app: &tauri::AppHandle, original_url: &str) -> Vec<UpdateCandidate> {
    let (source, prefix, proxy_url) = load_update_config(app);
    let github_proxy = if proxy_url.is_empty() {
        None
    } else {
        Some(proxy_url)
    };
    let mut candidates: Vec<UpdateCandidate> = Vec::new();
    if source == UpdateSource::Mirror && !prefix.trim().is_empty() {
        candidates.push((format!("{prefix}{original_url}"), None));
    }
    candidates.push((original_url.to_string(), github_proxy));
    candidates
}

/// 更新检查/下载的最大尝试次数（镜像源失败回退 GitHub，最多尝试 3 次）
const MAX_UPDATE_ATTEMPTS: usize = 3;

/// 按候选列表取第 `attempt` 次尝试的目标（候选耗尽后停留在最后一个候选重试）
fn pick_candidate(candidates: &[UpdateCandidate], attempt: usize) -> &UpdateCandidate {
    let idx = attempt.min(candidates.len().saturating_sub(1));
    &candidates[idx]
}

/// 构造更新专用 HTTP 客户端
///
/// 更新链路独立于全局代理：显式 `no_proxy()` 关闭环境变量代理，仅在
/// `proxy_url` 非空时附加独立加速代理（GitHub 源）。
fn build_update_client(
    timeout: std::time::Duration,
    proxy_url: Option<&str>,
) -> Result<reqwest::Client, String> {
    let mut builder = reqwest::Client::builder()
        .timeout(timeout)
        .no_proxy();
    if let Some(url) = proxy_url.filter(|u| !u.trim().is_empty()) {
        let proxy = reqwest::Proxy::all(url.trim())
            .map_err(|e| format!("更新代理地址无效: {}", e))?;
        builder = builder.proxy(proxy);
    }
    builder
        .build()
        .map_err(|e| format!("创建 HTTP 客户端失败: {}", e))
}

/// 启动期检查完成后向后端推送的事件名，与前端 `BACKEND_EVENTS.UPDATE_CHECK_RESULT` 保持一致
const UPDATE_CHECK_RESULT_EVENT: &str = "update-check-result";

/// 下载进度事件名，前端监听此事件获取下载字节数与总大小
const DOWNLOAD_PROGRESS_EVENT: &str = "update-download-progress";

/// 用户主动取消下载时返回给前端的错误标记
/// （前端据此区分「用户取消」与真实下载失败）
const DOWNLOAD_CANCELLED_ERROR: &str = "__UPDATE_DOWNLOAD_CANCELLED__";

/// 更新包存放目录名（位于系统缓存目录 `app_cache_dir` 下的独立子目录）
const UPDATE_DIR_NAME: &str = "updates_i_code";

/// 更新目录中保留的最近版本数量上限
const KEEP_UPDATE_VERSIONS: usize = 3;

/// 获取更新包存放目录：`{app_cache_dir}/updates`，不存在时自动创建
fn update_cache_dir(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    let dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| format!("无法获取系统缓存目录: {}", e))?
        .join(UPDATE_DIR_NAME);
    std::fs::create_dir_all(&dir).map_err(|e| format!("创建更新目录失败: {}", e))?;
    Ok(dir)
}

/// 清理更新目录，仅保留最近修改的 [`KEEP_UPDATE_VERSIONS`] 个版本安装包
///
/// 按文件修改时间倒序排列，保留最新 3 个文件，其余历史更新包删除；
/// 清理失败仅记录日志，不影响更新流程。
fn prune_update_dir(dir: &std::path::Path) {
    let entries = match std::fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) => {
            tracing::warn!("[download_update] 读取更新目录失败，跳过清理: {}", e);
            return;
        }
    };

    let mut files: Vec<(std::time::SystemTime, String, std::path::PathBuf)> = entries
        .filter_map(|entry| entry.ok())
        .filter(|entry| entry.path().is_file())
        .filter_map(|entry| {
            let modified = entry.metadata().ok()?.modified().ok()?;
            let name = entry.file_name().to_string_lossy().to_string();
            Some((modified, name, entry.path()))
        })
        .collect();

    // 最新修改的排在最前（修改时间相同则按文件名倒序保证顺序稳定）
    files.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| b.1.cmp(&a.1)));

    for (_, _, path) in files.into_iter().skip(KEEP_UPDATE_VERSIONS) {
        match std::fs::remove_file(&path) {
            Ok(()) => tracing::info!("[download_update] 已清理历史更新包: {:?}", path),
            Err(e) => tracing::warn!(
                "[download_update] 清理历史更新包失败 {:?}: {}",
                path,
                e
            ),
        }
    }
}

/// 更新包下载取消标志：
/// `cancel_update_download` Command 置位，下载循环检测到后中止并清理临时文件
static DOWNLOAD_CANCELLED: AtomicBool = AtomicBool::new(false);

/// 下载进度数据
#[derive(serde::Serialize, Clone)]
pub struct DownloadProgress {
    /// 已下载字节数
    pub downloaded: u64,
    /// 总字节数（未知时为 0）
    pub total: u64,
}

/// 更新检查响应（对应 GitHub Releases latest.json）
#[derive(serde::Serialize, serde::Deserialize)]
struct UpdateInfo {
    version: String,
    notes: String,
    #[serde(rename = "pub_date")]
    pub_date: String,
    platforms: HashMap<String, PlatformEntry>,
}

#[derive(serde::Serialize, serde::Deserialize)]
pub struct PlatformEntry {
    signature: String,
    url: String,
}

/// 检查更新结果（返回给前端）
#[derive(serde::Serialize)]
pub struct CheckUpdateResult {
    /// 是否需要更新
    pub has_update: bool,
    /// 最新版本是否为预览版（含 -beta 后缀）
    pub is_beta: bool,
    /// 当前版本号
    pub current_version: String,
    /// 最新版本号
    pub latest_version: String,
    /// 更新日志
    pub notes: String,
    /// 发布日期
    pub pub_date: String,
    /// 各平台安装包信息
    pub platforms: HashMap<String, PlatformEntry>,
}

/// 去除版本号的 v 前缀
fn strip_v(v: &str) -> &str {
    v.strip_prefix('v').unwrap_or(v)
}

/// 版本号比较：返回 true 表示 remote > local
/// 自动处理 v 前缀（如 v0.0.1、0.0.1-beta1）
fn is_newer_version(remote: &str, local: &str) -> bool {
    fn parse(v: &str) -> (Vec<u32>, String) {
        let v = strip_v(v);
        if let Some(idx) = v.find('-') {
            let parts = v[..idx].split('.').filter_map(|s| s.parse().ok()).collect();
            let pre = v[idx + 1..].to_string();
            (parts, pre)
        } else {
            let parts = v.split('.').filter_map(|s| s.parse().ok()).collect();
            (parts, String::new())
        }
    }

    let (r_parts, r_pre) = parse(remote);
    let (l_parts, l_pre) = parse(local);

    for i in 0..r_parts.len().max(l_parts.len()) {
        let rp = r_parts.get(i).copied().unwrap_or(0);
        let lp = l_parts.get(i).copied().unwrap_or(0);
        if rp != lp {
            return rp > lp;
        }
    }

    // pre-release 版本低于正式版
    if r_pre.is_empty() && !l_pre.is_empty() {
        return true;
    }
    if !r_pre.is_empty() && l_pre.is_empty() {
        return false;
    }
    r_pre > l_pre
}

/// 检查版本号是否包含 beta 标识
fn is_beta_version(version: &str) -> bool {
    version.to_lowercase().contains("beta")
}

/// 执行一次更新检查的核心逻辑（供 Command 与启动期事件推送复用）
///
/// 拉取 GitHub Releases 的 `latest.json`（或镜像源），与当前版本比较，返回结构化结果。
/// 镜像源失败时回退到 GitHub 源，最多尝试 [`MAX_UPDATE_ATTEMPTS`] 次。
async fn check_update_internal(app: &tauri::AppHandle) -> Result<CheckUpdateResult, String> {
    let candidates = resolve_update_candidates(app, GITHUB_BASE);
    let current_version = app
        .config()
        .version
        .clone()
        .unwrap_or_else(|| "0.0.1".into());

    tracing::info!("[check_update] current version: {}", current_version);

    let mut last_err = String::from("没有可用的更新源");
    for attempt in 0..MAX_UPDATE_ATTEMPTS {
        let (url, proxy_url) = pick_candidate(&candidates, attempt);
        tracing::info!(
            "[check_update] 第 {}/{} 次尝试 fetching: {}",
            attempt + 1,
            MAX_UPDATE_ATTEMPTS,
            url
        );

        let result: Result<CheckUpdateResult, String> = async {
            let client =
                build_update_client(std::time::Duration::from_secs(15), proxy_url.as_deref())?;

            let resp = client
                .get(url)
                .send()
                .await
                .map_err(|e| format!("请求 latest.json 失败: {}", e))?;

            if !resp.status().is_success() {
                return Err(format!("HTTP {}", resp.status()));
            }

            let update: UpdateInfo = resp
                .json()
                .await
                .map_err(|e| format!("解析 latest.json 失败: {}", e))?;

            let has_update = is_newer_version(&update.version, &current_version);
            let is_beta = is_beta_version(&update.version);

            tracing::info!(
                "[check_update] remote: {}, current: {}, has_update: {}, is_beta: {}",
                update.version,
                current_version,
                has_update,
                is_beta
            );

            Ok(CheckUpdateResult {
                has_update,
                is_beta,
                current_version: current_version.clone(),
                latest_version: update.version,
                notes: update.notes,
                pub_date: update.pub_date,
                platforms: update.platforms,
            })
        }
        .await;

        match result {
            Ok(r) => return Ok(r),
            Err(e) => {
                tracing::warn!("[check_update] 第 {} 次尝试失败: {}", attempt + 1, e);
                last_err = e;
            }
        }
    }

    Err(last_err)
}

/// 检查 GitHub Releases 是否有新版本（前端手动触发）
#[tauri::command]
pub async fn check_update(app: tauri::AppHandle) -> Result<CheckUpdateResult, String> {
    check_update_internal(&app).await
}

/// 下载更新安装包并触发安装
///
/// 流程：
///   1. 通过 reqwest 流式下载安装包到系统临时目录（镜像源失败回退 GitHub，最多尝试 3 次）
///   2. 下载过程中通过 `update-download-progress` 事件推送进度
///   3. 下载过程中检测取消标志（`cancel_update_download` 置位），中止并清理临时文件
///   4. 下载完成后根据平台打开/执行安装包
///
/// 参数：
///   - `url`：安装包下载地址（来自 latest.json platforms）
///   - `file_name`：保存的文件名（如 `i-code_0.0.3_x64-setup.exe`）
///
/// 用户主动取消时返回 `__UPDATE_DOWNLOAD_CANCELLED__` 标记错误（前端据此静默处理）
#[tauri::command]
pub async fn download_and_install_update(
    app: tauri::AppHandle,
    url: String,
    file_name: String,
) -> Result<(), String> {
    use futures::StreamExt;
    use tokio::io::AsyncWriteExt;

    // 重置取消标志，开始一次全新下载
    DOWNLOAD_CANCELLED.store(false, Ordering::SeqCst);

    let candidates = resolve_update_candidates(&app, &url);
    let update_dir = update_cache_dir(&app)?;
    let file_path = update_dir.join(&file_name);

    let mut last_err = String::from("没有可用的更新源");
    let mut downloaded_ok = false;

    for attempt in 0..MAX_UPDATE_ATTEMPTS {
        let (download_url, proxy_url) = pick_candidate(&candidates, attempt);
        tracing::info!(
            "[download_update] 第 {}/{} 次尝试下载: {}",
            attempt + 1,
            MAX_UPDATE_ATTEMPTS,
            download_url
        );

        let client =
            build_update_client(std::time::Duration::from_secs(300), proxy_url.as_deref())?;

        let resp = match client.get(download_url).send().await {
            Ok(r) if r.status().is_success() => r,
            Ok(r) => {
                last_err = format!("下载失败: HTTP {}", r.status());
                tracing::warn!("[download_update] 第 {} 次尝试失败: {}", attempt + 1, last_err);
                continue;
            }
            Err(e) => {
                last_err = format!("请求安装包失败: {}", e);
                tracing::warn!("[download_update] 第 {} 次尝试失败: {}", attempt + 1, last_err);
                continue;
            }
        };

        let total = resp.content_length().unwrap_or(0);

        tracing::info!("[download_update] 保存到: {:?}", file_path);

        let mut file = tokio::fs::File::create(&file_path)
            .await
            .map_err(|e| format!("创建文件失败: {}", e))?;

        let mut stream = resp.bytes_stream();
        let mut downloaded: u64 = 0;
        let mut stream_err: Option<String> = None;

        while let Some(chunk) = stream.next().await {
            // 用户请求停止下载：删除半成品文件并返回取消标记
            if DOWNLOAD_CANCELLED.load(Ordering::SeqCst) {
                drop(file);
                let _ = tokio::fs::remove_file(&file_path).await;
                tracing::info!(
                    "[download_update] 用户取消下载，已清理临时文件: {:?}",
                    file_path
                );
                return Err(DOWNLOAD_CANCELLED_ERROR.into());
            }

            let chunk = match chunk {
                Ok(c) => c,
                Err(e) => {
                    stream_err = Some(format!("下载中断: {}", e));
                    break;
                }
            };
            file.write_all(&chunk)
                .await
                .map_err(|e| format!("写入文件失败: {}", e))?;
            downloaded += chunk.len() as u64;

            // 每 256KB 或下载完成时推送进度，避免事件过于频繁
            if total == 0 || downloaded % (256 * 1024) < chunk.len() as u64 || downloaded == total {
                let _ = app.emit(
                    DOWNLOAD_PROGRESS_EVENT,
                    DownloadProgress { downloaded, total },
                );
            }
        }

        if let Some(err) = stream_err {
            // 流式下载中断：清理半成品，按候选源重试
            drop(file);
            let _ = tokio::fs::remove_file(&file_path).await;
            last_err = err;
            tracing::warn!("[download_update] 第 {} 次尝试中断: {}", attempt + 1, last_err);
            continue;
        }

        file.flush()
            .await
            .map_err(|e| format!("刷新文件缓冲失败: {}", e))?;
        drop(file);
        downloaded_ok = true;
        break;
    }

    if !downloaded_ok {
        return Err(last_err);
    }

    // 下载完成瞬间用户仍可能点击停止：安装前做最后一次取消检查
    if DOWNLOAD_CANCELLED.load(Ordering::SeqCst) {
        let _ = tokio::fs::remove_file(&file_path).await;
        tracing::info!("[download_update] 用户取消下载，已清理临时文件: {:?}", file_path);
        return Err(DOWNLOAD_CANCELLED_ERROR.into());
    }

    tracing::info!("[download_update] 下载完成，触发安装: {:?}", file_path);

    // 更新目录仅保留最近 3 个版本，清理更早的历史更新包
    prune_update_dir(&update_dir);

    // 根据平台触发安装
    #[cfg(target_os = "windows")]
    {
        // Windows：NSIS 静默安装 + 安装完成后自动重启应用
        //
        // - `/S`：静默模式（无界面、无确认弹窗）
        // - `/UPDATE`：更新模式（跳过 WebView2 下载与快捷方式重建）
        // - `/R`：安装完成后由安装器重新启动主程序（`nsis_tauri_utils::RunAsUser`）
        //
        // 静默安装期间安装器会自动结束正在运行的实例，因此这里启动安装器后
        // 主动优雅退出当前进程，避免被强杀导致数据库连接/日志刷盘不完整。
        std::process::Command::new(&file_path)
            .args(["/S", "/UPDATE", "/R"])
            .spawn()
            .map_err(|e| format!("启动安装程序失败: {}", e))?;

        let app_handle = app.clone();
        tauri::async_runtime::spawn(async move {
            // 给安装器留出启动时间、并让前端有机会展示「安装程序已启动」提示后，
            // 再优雅退出当前实例：安装器（/S 静默模式）会接管并替换文件，
            // 安装完成后由 `/R` 自动重新启动应用。
            tokio::time::sleep(std::time::Duration::from_millis(1200)).await;
            tracing::info!("[download_update] 静默安装已启动，退出当前实例以便完成替换");
            app_handle.exit(0);
        });
    }

    #[cfg(target_os = "macos")]
    {
        // macOS：.app.tar.gz → 解压后打开 .app
        // 先解压到临时目录
        let temp_dir = std::env::temp_dir();
        let extract_dir = temp_dir.join("i-code-update");
        let _ = std::fs::remove_dir_all(&extract_dir);
        std::fs::create_dir_all(&extract_dir)
            .map_err(|e| format!("创建解压目录失败: {}", e))?;

        // 使用系统 tar 解压
        let status = std::process::Command::new("tar")
            .args(["xzf", file_path.to_str().unwrap(), "-C", extract_dir.to_str().unwrap()])
            .status()
            .map_err(|e| format!("解压失败: {}", e))?;

        if !status.success() {
            return Err("解压安装包失败".into());
        }

        // 查找 .app bundle 并打开
        let entries: Vec<_> = std::fs::read_dir(&extract_dir)
            .map_err(|e| format!("读取解压目录失败: {}", e))?
            .filter_map(|e| e.ok())
            .collect();

        let app_entry = entries
            .iter()
            .find(|e| {
                e.file_name()
                    .to_string_lossy()
                    .ends_with(".app")
            })
            .ok_or("未找到 .app 安装包")?;

        std::process::Command::new("open")
            .arg(app_entry.path())
            .spawn()
            .map_err(|e| format!("打开应用失败: {}", e))?;
    }

    #[cfg(target_os = "linux")]
    {
        // Linux：AppImage → 添加执行权限后运行
        use std::os::unix::fs::PermissionsExt;
        let mut perms = std::fs::metadata(&file_path)
            .map_err(|e| format!("读取文件权限失败: {}", e))?
            .permissions();
        perms.set_mode(0o755);
        std::fs::set_permissions(&file_path, perms)
            .map_err(|e| format!("设置执行权限失败: {}", e))?;

        std::process::Command::new(&file_path)
            .spawn()
            .map_err(|e| format!("启动安装程序失败: {}", e))?;
    }

    Ok(())
}

/// 用户请求停止下载更新包
///
/// 仅置位取消标志；`download_and_install_update` 的下载循环检测到后
/// 会中止下载、删除已下载的临时文件并返回取消标记。
#[tauri::command]
pub async fn cancel_update_download() -> Result<(), String> {
    DOWNLOAD_CANCELLED.store(true, Ordering::SeqCst);
    tracing::info!("[download_update] 收到取消下载请求");
    Ok(())
}

///
/// 无论是否有更新（甚至请求失败）都会推送 `update-check-result` 事件，
/// 前端依据 `has_update` / `is_beta` 决定是否在标题栏展示更新入口：
/// - `has_update=true` 且 `is_beta=false`：展示更新 icon；
/// - `has_update=false` 或 `is_beta=true`：关闭更新 icon（实现自动关闭）。
///
/// 请求失败时推送一个「无更新」结果，确保前端能可靠关闭更新图标。
pub async fn run_update_check_and_emit(app: tauri::AppHandle) {
    let current_version = app
        .config()
        .version
        .clone()
        .unwrap_or_else(|| "0.0.1".into());
    match check_update_internal(&app).await {
        Ok(result) => {
            tracing::info!(
                "[update_check] 推送结果：has_update={}, is_beta={}",
                result.has_update,
                result.is_beta
            );
            let _ = app.emit(UPDATE_CHECK_RESULT_EVENT, &result);
        }
        Err(e) => {
            tracing::warn!("[update_check] 启动期检查失败：{}", e);
            let fallback = CheckUpdateResult {
                has_update: false,
                is_beta: false,
                current_version: current_version.clone(),
                latest_version: current_version,
                notes: String::new(),
                pub_date: String::new(),
                platforms: HashMap::new(),
            };
            let _ = app.emit(UPDATE_CHECK_RESULT_EVENT, &fallback);
        }
    }
}
