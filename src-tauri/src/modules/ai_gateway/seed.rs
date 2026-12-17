//! # 内置供应商与模型种子数据加载
//!
//! 项目发版时随二进制打包两个 JSON 文件：
//! - `data/builtin-providers.json`
//! - `data/builtin-models.json`
//!
//! 这些文件**不导入数据库**，运行时通过 `include_str!` 嵌入二进制，
//! 由 Service 层在需要时解析并与数据库中用户自定义数据合并返回。
//!
//! ## 使用场景
//!
//! - 前端「从内置供应商添加」列表
//! - 前端「从内置模型添加」列表（可按供应商类型筛选）
//! - 创建供应商时一键填充默认 baseUrl / auth 配置
//! - 创建模型时一键填充默认 maxTokens / family 等配置
//!
//! ## 版本控制
//!
//! JSON 文件中的 `version` 字段用于未来判断是否需要刷新缓存或提示用户。
//! v0.1 仅做展示，不做版本校验逻辑。

use serde::{Deserialize, Serialize};

use crate::error::IcodeResult;

/// 内置模型能力配置
/// 对应参考项目 ModelCapabilities，以及 data/builtin-models.json 中的 `capabilities` 字段。
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuiltinModelCapabilities {
    /// 是否支持工具/函数调用；可能是布尔值或最大工具数
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tool_calling: Option<serde_json::Value>,
    /// 是否支持图片输入
    #[serde(skip_serializing_if = "Option::is_none")]
    pub image_input: Option<bool>,
    /// 编辑器工具提示，如 `multi-find-replace`、`apply-patch`
    #[serde(skip_serializing_if = "Option::is_none")]
    pub edit_tools: Option<String>,
}

/// 内置模型思考配置
/// 对应参考项目 thinking 字段，以及 data/builtin-models.json 中的 `thinking` 字段。
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuiltinModelThinking {
    #[serde(rename = "type")]
    #[serde(default)]
    pub thinking_type: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub effort: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub budget_tokens: Option<i64>,
}

/// 内置供应商预设
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuiltinProvider {
    /// 供应商标识符，如 `openai`
    pub id: String,
    /// 展示名称（英文）
    pub display_name: String,
    /// 中文展示名称，无中文名时为空串
    #[serde(default)]
    pub display_cn_name: String,
    /// UI 分组，如 `General` / `Local`
    pub category: String,
    /// 协议类型，如 `openai-chat-completion`
    pub provider_type: String,
    /// 该供应商支持的全部协议类型列表（含 provider_type），如 `["openai-chat-completion", "anthropic"]`
    ///
    /// 用于「从内置预设创建」时预填充协议类型与认证方式的可选范围；
    /// 未提供时回退为 `[provider_type]`。
    #[serde(default)]
    pub provider_types: Vec<String>,
    /// 默认 API Base URL
    pub base_url: String,
    /// 是否原样使用 base URL
    #[serde(default)]
    pub use_raw_base_url: bool,
    /// 供应商备注（来自内置预设，创建供应商时自动填充 remark 字段）
    #[serde(default)]
    pub remark: Option<String>,
    /// 支持的认证方法列表，如 `["api-key"]`
    pub auth_methods: Vec<String>,
    /// 默认认证配置（用户创建时可一键填充）
    pub default_auth: Option<serde_json::Value>,
    /// 是否默认开启官方模型自动拉取
    #[serde(default)]
    pub auto_fetch_official_models: bool,
    /// 是否视觉生成供应商（仅 vision 预设携带 true；
    /// 该类供应商不进入原网关转发逻辑与虚拟供应商逻辑，其模型不进入 /v1/models）
    #[serde(default)]
    pub is_media_generation: bool,
    /// 排序优先级
    pub sort_order: i64,
    /// 默认附加请求头（用户创建供应商时自动填充到 provider_extra_headers 表）
    #[serde(default)]
    pub default_extra_headers: Option<std::collections::HashMap<String, String>>,
    /// 默认关联模型（用户创建供应商时自动创建 gateway_models）
    /// 对应 data/builtin-providers.json 中的 `defaultModels` 字段
    #[serde(default)]
    pub default_models: Option<Vec<BuiltinProviderDefaultModel>>,
}

/// 内置供应商默认关联模型
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuiltinProviderDefaultModel {
    /// 实际发给供应商的模型 ID（网关对外路由 `{provider_slug}/{model_id}` 的 model_id）
    pub model_id: String,
    /// 展示名称（可选，缺省时使用匹配到的内置模型展示名）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub display_name: Option<String>,
    /// 在 data/builtin-models.json 中匹配的模型 id（可选，缺省时该条目不参与内置模型匹配）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub match_model_id: Option<String>,
}

/// 内置模型预设
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuiltinModel {
    /// 模型标识符，如 `gpt-4.1`
    pub id: String,
    /// 展示名称
    pub display_name: String,
    /// 模型背景简介（参数/性能/发布日期等），仅用于前端内置模型列表悬浮展示，不落库
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub background: Option<String>,
    /// 模型族
    pub family: String,
    /// 适配的供应商类型列表
    pub provider_types: Vec<String>,
    /// 最大输入 Token 数
    pub max_input_tokens: Option<i64>,
    /// 最大输出 Token 数
    pub max_output_tokens: Option<i64>,
    /// Token 计数乘数
    #[serde(default = "crate::modules::ai_gateway::types::default_token_multiplier")]
    pub token_count_multiplier: f64,
    /// 是否支持流式输出
    pub stream: Option<bool>,
    /// 是否支持并行工具调用
    pub parallel_tool_calling: Option<bool>,
    /// 分词器选项，如 `openai`、`deepseek`、`default`
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tokenizer: Option<String>,
    /// 默认采样温度（API 默认值）
    #[serde(skip_serializing_if = "Option::is_none")]
    pub temperature: Option<f64>,
    /// 默认核采样 top_p
    #[serde(skip_serializing_if = "Option::is_none")]
    pub top_p: Option<f64>,
    /// 默认频率惩罚
    #[serde(skip_serializing_if = "Option::is_none")]
    pub frequency_penalty: Option<f64>,
    /// 默认存在惩罚
    #[serde(skip_serializing_if = "Option::is_none")]
    pub presence_penalty: Option<f64>,
    /// 推理力度（reasoning_effort）推荐枚举值列表，如 `["low","medium","high","none"]`
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thinking_effort_options: Option<Vec<String>>,
    /// 工具选择策略（tool_choice）推荐枚举值列表，如 `["auto","none","required"]`
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool_choice_options: Option<Vec<String>>,
    /// 模型能力配置
    #[serde(skip_serializing_if = "Option::is_none")]
    pub capabilities: Option<BuiltinModelCapabilities>,
    /// 思考模式配置
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thinking: Option<BuiltinModelThinking>,
}

/// 内置供应商列表包装
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuiltinProvidersManifest {
    pub version: String,
    pub description: String,
    pub providers: Vec<BuiltinProvider>,
}

/// 内置模型列表包装
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuiltinModelsManifest {
    pub version: String,
    pub description: String,
    pub models: Vec<BuiltinModel>,
}

/// 加载内置供应商预设（编译时嵌入二进制）
///
/// 使用 `include_str!` 确保 JSON 随应用一起分发，不依赖运行时文件系统。
pub fn load_builtin_providers() -> IcodeResult<Vec<BuiltinProvider>> {
    const JSON: &str = include_str!("../../../data/builtin-providers.json");
    let manifest: BuiltinProvidersManifest = serde_json::from_str(JSON)?;
    Ok(manifest.providers)
}

/// 加载内置模型预设（编译时嵌入二进制）
pub fn load_builtin_models() -> IcodeResult<Vec<BuiltinModel>> {
    const JSON: &str = include_str!("../../../data/builtin-models.json");
    let manifest: BuiltinModelsManifest = serde_json::from_str(JSON)?;
    Ok(manifest.models)
}

/// 加载内置视觉生成供应商预设（编译时嵌入二进制）
///
/// 视觉生成供应商预设**仅来自** `data/builtin-providers-vision.json`，
/// 不合并进通用内置列表（`load_builtin_providers` 不返回视觉生成条目）。
pub fn load_builtin_media_providers() -> IcodeResult<Vec<BuiltinProvider>> {
    const JSON: &str = include_str!("../../../data/builtin-providers-vision.json");
    let manifest: BuiltinProvidersManifest = serde_json::from_str(JSON)?;
    Ok(manifest.providers)
}

/// 加载内置视觉生成模型预设（编译时嵌入二进制）
///
/// 视觉生成模型预设**仅来自** `data/builtin-models-vision.json`，
/// 不合并进通用内置列表（`load_builtin_models` 不返回视觉生成条目）。
pub fn load_builtin_media_models() -> IcodeResult<Vec<BuiltinModel>> {
    const JSON: &str = include_str!("../../../data/builtin-models-vision.json");
    let manifest: BuiltinModelsManifest = serde_json::from_str(JSON)?;
    Ok(manifest.models)
}

/// 按 ID 查找内置供应商（先查通用预设，再查视觉生成预设）
#[allow(dead_code)]
pub fn find_builtin_provider(id: &str) -> IcodeResult<Option<BuiltinProvider>> {
    if let Some(p) = load_builtin_providers()?.into_iter().find(|p| p.id == id) {
        return Ok(Some(p));
    }
    Ok(load_builtin_media_providers()?
        .into_iter()
        .find(|p| p.id == id))
}

/// 按 ID 查找内置模型（先查通用预设，再查视觉生成预设）
#[allow(dead_code)]
pub fn find_builtin_model(id: &str) -> IcodeResult<Option<BuiltinModel>> {
    if let Some(m) = load_builtin_models()?.into_iter().find(|m| m.id == id) {
        return Ok(Some(m));
    }
    Ok(load_builtin_media_models()?
        .into_iter()
        .find(|m| m.id == id))
}

/// 按供应商类型筛选内置模型（含通用与视觉生成预设）
pub fn filter_builtin_models_by_provider_type(provider_type: &str) -> IcodeResult<Vec<BuiltinModel>> {
    let mut models = load_builtin_models()?;
    models.extend(load_builtin_media_models()?);
    Ok(models
        .into_iter()
        .filter(|m| m.provider_types.iter().any(|pt| pt == provider_type))
        .collect())
}

/// 归一化模型 ID 用于比较：转小写并移除分隔符（`-` `_` `.` 空白）
///
/// 官方模型 ID 与内置预设 ID 在分隔符写法上常不一致（如 `hy4-flash-free` 对应 `hy4flash`），
/// 归一化后可忽略大小写与分隔符差异做精确/前缀匹配。
fn normalize_model_id(id: &str) -> String {
    id.trim()
        .to_lowercase()
        .chars()
        .filter(|c| !matches!(c, '-' | '_' | '.' | ' ' | '\t'))
        .collect()
}

/// 生成匹配候选：原始 ID、去除供应商前缀后的末段，以及该末段逐级去掉尾部连字符段的收缩结果
///
/// 与前端 `extractModelNameCandidates` 保持一致（如 `zai/glm-5.3-flash-20260826`
/// → `zai/glm-5.3-flash-20260826` / `glm-5.3-flash-20260826` / `glm-5.3-flash` / `glm-5.3` / `glm`）。
fn model_id_candidates(id: &str) -> Vec<String> {
    let lower = id.trim().to_lowercase();
    let mut raw = vec![normalize_model_id(&lower)];
    let last = lower
        .rsplit(['/', ':'])
        .next()
        .unwrap_or("")
        .trim()
        .to_string();
    if last.is_empty() {
        return raw;
    }
    raw.push(normalize_model_id(&last));
    let parts: Vec<&str> = last.split('-').collect();
    for i in (1..parts.len()).rev() {
        raw.push(normalize_model_id(&parts[..i].join("-")));
    }
    raw.retain(|s| !s.is_empty());
    raw.dedup();
    raw
}

/// 判断内置模型 ID 相对目标 ID 多出的尾部是否为版本/日期后缀（纯数字）
///
/// 仅当多余部分为纯数字时才允许「内置 ID 以目标 ID 开头」的反向匹配，
/// 避免 `sensenova-6.8-flash` 被误匹配到 `sensenova-6.8-flash-lite` 一类不同型号变体。
fn is_version_suffix(suffix: &str) -> bool {
    !suffix.is_empty() && suffix.chars().all(|c| c.is_ascii_digit())
}

/// 在已加载的内置模型中按 id 匹配，返回首个匹配项
///
/// 匹配优先级（与前端 `findBuiltinByModelId` 保持一致）：
/// 0. 候选（原始 / 去供应商前缀 / 去尾部连字符段）归一化后精确匹配
/// 1. 目标 id 以内置模型 id 开头（优先选最长，如 `hy4flash-free` 匹配 `hy4flash` 而非 `hy4`）
/// 2. 内置模型 id 以目标 id 开头且多余部分为纯数字版本/日期后缀（优先选最短，如 `deepseek-v3` 匹配 `deepseek-v3-0324`）
/// 3. 双向包含（内置 id 是目标子串时选最长；反之仅在多余部分为纯数字时选最短）
pub fn find_builtin_model_in(models: &[BuiltinModel], id: &str) -> Option<BuiltinModel> {
    let lower = id.trim().to_lowercase();
    let target = normalize_model_id(&lower);
    if target.is_empty() {
        return None;
    }

    // 内置模型 ID 归一化缓存（顺序与原始列表一致）
    let normalized: Vec<(String, &BuiltinModel)> = models
        .iter()
        .map(|m| (normalize_model_id(&m.id), m))
        .collect();

    // 0. 候选精确匹配（忽略大小写与分隔符）
    let candidates = model_id_candidates(id);
    for candidate in &candidates {
        if let Some((_, hit)) = normalized.iter().find(|(nid, _)| nid == candidate) {
            return Some((*hit).clone());
        }
    }

    // 1. 目标 ID 以内置模型 ID 开头：多个候选时取最长，避免短 ID 抢先命中
    if let Some((_, hit)) = normalized
        .iter()
        .filter(|(nid, _)| target.starts_with(nid.as_str()))
        .max_by_key(|(nid, _)| nid.len())
    {
        return Some((*hit).clone());
    }

    // 2. 内置模型 ID 以目标 ID 开头，且多余部分为纯数字（版本/日期后缀，如 `mistral-small-2603`）
    if let Some((_, hit)) = normalized
        .iter()
        .filter(|(nid, _)| {
            nid.starts_with(&target) && is_version_suffix(&nid[target.len()..])
        })
        .min_by_key(|(nid, _)| nid.len())
    {
        return Some((*hit).clone());
    }

    // 3. 双向包含：内置 id 是目标子串时取最长
    if let Some((_, hit)) = normalized
        .iter()
        .filter(|(nid, _)| target.contains(nid.as_str()))
        .max_by_key(|(nid, _)| nid.len())
    {
        return Some((*hit).clone());
    }
    //    目标 id 是内置 id 子串时，仅当多余部分全为数字才接受，避免误命中不同型号变体
    normalized
        .iter()
        .filter_map(|(nid, hit)| {
            let idx = nid.find(&target)?;
            let rest = format!("{}{}", &nid[..idx], &nid[idx + target.len()..]);
            is_version_suffix(&rest).then_some((nid, *hit))
        })
        .min_by_key(|(nid, _)| nid.len())
        .map(|(_, hit)| hit.clone())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_load_builtin_providers() {
        let providers = load_builtin_providers().unwrap();
        assert!(!providers.is_empty());
        assert!(providers.iter().any(|p| p.id == "openai"));
    }

    #[test]
    fn test_load_builtin_models() {
        let models = load_builtin_models().unwrap();
        assert!(!models.is_empty());
        assert!(models.iter().any(|m| m.id == "gpt-4.1"));
    }

    #[test]
    fn test_find_builtin_model_matches_separator_variants() {
        let models = load_builtin_models().unwrap();
        // 分隔符差异：`hy4-flash-free` 应命中 `hy4flash`，不能被更短的 `hy4` 抢先
        assert_eq!(
            find_builtin_model_in(&models, "hy4-flash-free").map(|m| m.id),
            Some("hy4flash".to_string())
        );
        // 带供应商前缀 + 无分隔符写法
        assert_eq!(
            find_builtin_model_in(&models, "tencent/hy4flash-free").map(|m| m.id),
            Some("hy4flash".to_string())
        );
        // 实际模型 ID 直接命中
        assert_eq!(
            find_builtin_model_in(&models, "hy4flash").map(|m| m.id),
            Some("hy4flash".to_string())
        );
        // 精确命中保持
        assert_eq!(
            find_builtin_model_in(&models, "hy4").map(|m| m.id),
            Some("hy4".to_string())
        );
        // 日期后缀前缀匹配
        assert_eq!(
            find_builtin_model_in(&models, "gpt-4.1-2025-01-01").map(|m| m.id),
            Some("gpt-4.1".to_string())
        );
        // 精确命中新预设
        assert_eq!(
            find_builtin_model_in(&models, "sensenova-6.9-flash").map(|m| m.id),
            Some("sensenova-6.9-flash".to_string())
        );
        // 非数字后缀属于不同型号变体：sensenova-6.8-flash 不得误命中 sensenova-6.8-flash-lite
        assert_eq!(
            find_builtin_model_in(&models, "sensenova-6.8-flash").map(|m| m.id),
            None
        );
        assert_eq!(
            find_builtin_model_in(&models, "sensenova-6.8-flash-lite").map(|m| m.id),
            Some("sensenova-6.8-flash-lite".to_string())
        );
        // 纯数字后缀仍可反向前缀命中（如 mistral-small → mistral-small-2603）
        assert_eq!(
            find_builtin_model_in(&models, "mistral-small").map(|m| m.id),
            Some("mistral-small-2603".to_string())
        );
    }

    #[test]
    fn test_media_presets_exclusive_source() {
        // 视觉生成预设仅来自 vision JSON：通用列表不含视觉生成条目
        let generic_providers = load_builtin_providers().unwrap();
        assert!(generic_providers.iter().all(|p| p.id != "sensenova-image"));
        let generic_models = load_builtin_models().unwrap();
        assert!(generic_models.iter().all(|m| m.id != "sensenova-u1-fast"));

        // 视觉生成预设加载自 vision JSON
        let media_providers = load_builtin_media_providers().unwrap();
        assert!(media_providers.iter().any(|p| p.id == "sensenova-image"));
        let media_models = load_builtin_media_models().unwrap();
        assert!(media_models.iter().any(|m| m.id == "sensenova-u1-fast"));

        // 按 ID 查找可同时命中两个来源
        assert!(find_builtin_provider("sensenova-image").unwrap().is_some());
        assert!(find_builtin_model("sensenova-u1-fast").unwrap().is_some());

        // 按协议类型筛选可命中视觉生成模型
        let filtered =
            filter_builtin_models_by_provider_type("sensenova-image-generation").unwrap();
        assert!(filtered.iter().any(|m| m.id == "sensenova-u1-fast"));
    }

    #[test]
    fn test_find_builtin_provider() {
        let provider = find_builtin_provider("openai").unwrap();
        assert!(provider.is_some());
        // 参考项目将 OpenAI 主供应商类型定义为 openai-responses
        assert_eq!(provider.unwrap().provider_type, "openai-responses");
    }

    #[test]
    fn test_filter_builtin_models_by_provider_type() {
        let models = filter_builtin_models_by_provider_type("anthropic").unwrap();
        assert!(!models.is_empty());
        // 参考项目中 Anthropic 主供应商类型为 anthropic，包含 claude-sonnet-5 等
        assert!(models.iter().any(|m| m.id == "claude-sonnet-5"));
    }
}
