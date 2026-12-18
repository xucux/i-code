import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * 读取 version_history.json
 *
 * @param {string} historyPath  version_history.json 绝对路径
 * @returns {{ schemaVersion: number, versions: Array<{version: string, date: string, title: Record<string,string>, content: Record<string,string>}> }}
 */
export function loadVersionHistory(historyPath) {
  if (!existsSync(historyPath)) {
    throw new Error(`version_history.json not found: ${historyPath}`);
  }
  const raw = readFileSync(historyPath, 'utf-8');
  const data = JSON.parse(raw);
  if (!data || !Array.isArray(data.versions)) {
    throw new Error(`Invalid version_history.json: missing versions array (${historyPath})`);
  }
  return data;
}

/**
 * 从版本历史中查找指定版本条目
 *
 * @param {ReturnType<typeof loadVersionHistory>} history
 * @param {string} version 正式版本号（不含 v 前缀与 -beta 后缀）
 */
export function findVersionEntry(history, version) {
  return history.versions.find((entry) => entry.version === version);
}

/**
 * 按语言取值，缺失时回退 zh-CN / en
 *
 * @param {Record<string, string> | undefined} map
 * @param {string} language
 */
function pickLocalized(map, language) {
  if (!map) return '';
  return map[language] ?? map['zh-CN'] ?? map.en ?? Object.values(map)[0] ?? '';
}

/**
 * 生成指定版本的 notes 内容（与旧 CHANGELOG 章节输出格式对齐）
 *
 * @param {string} historyPath   version_history.json 路径
 * @param {string} version       正式版本号（不含 -beta 后缀）
 * @param {boolean} isBeta       是否为预览版
 * @param {string} language      语言代码，默认 zh-CN
 * @returns {string}
 */
export function extractVersionNotes(historyPath, version, isBeta, language = 'zh-CN') {
  const history = loadVersionHistory(historyPath);
  const entry = findVersionEntry(history, version);

  if (!entry) {
    console.error(`[extractVersionNotes] ⚠ No entry found for version "${version}" in version_history.json`);
    return '';
  }

  const lines = [];
  if (isBeta) {
    lines.push('> [!WARNING]');
    lines.push('> 🚨 该版本为预览版（Beta），可能包含未完善的功能 🚧');
    lines.push('>');
    lines.push('> 🚨 This version is a preview (Beta) and may contain incomplete features 🚧.');
    lines.push('');
  }

  const title = pickLocalized(entry.title, language);
  const content = pickLocalized(entry.content, language).trim();

  lines.push(`## [${entry.version}] - ${entry.date}`);
  lines.push('');
  if (title) {
    lines.push(`**${title}**`);
    lines.push('');
  }
  if (content) {
    lines.push(content);
  }

  const result = lines.join('\n').trim();
  console.warn(`[extractVersionNotes] extracted ${result.split('\n').length} lines for v${version}`);
  return result;
}

/**
 * 解析默认 version_history.json 路径
 *
 * @param {string | undefined} argPath CLI 参数传入的路径
 */
export function resolveHistoryPath(argPath) {
  return resolve(process.cwd(), argPath || 'version_history.json');
}
