import { useCallback, useEffect, useState } from 'react'
import { invokeCommand } from '@/hooks/use-command'
import { toIcodeError } from '@/core/errors'
import type { VersionHistoryEntry, VersionHistoryFile } from '@/modules/settings/types'

/** 版本历史加载状态 */
export type VersionHistoryState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'done'; data: VersionHistoryFile }
  | { status: 'error'; message: string }

/** 模块级缓存：多个组件（更新历史 / 更新弹窗）共享同一份本地嵌入的版本历史 */
let cachedHistory: VersionHistoryFile | null = null
let inflightHistory: Promise<VersionHistoryFile> | null = null

function fetchVersionHistory(force = false): Promise<VersionHistoryFile> {
  if (!force && cachedHistory) return Promise.resolve(cachedHistory)
  if (!force && inflightHistory) return inflightHistory
  const request = invokeCommand<VersionHistoryFile>('settings_fetch_version_history')
    .then((data) => {
      cachedHistory = data
      return data
    })
    .finally(() => {
      if (inflightHistory === request) inflightHistory = null
    })
  inflightHistory = request
  return request
}

/** 将界面语言归一化为版本历史支持的语言代码（仅 zh-CN / en） */
export function resolveHistoryLanguage(language: string): string {
  return language.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en'
}

/** 从多语言映射中按当前语言取值，缺失时依次回退 */
function pickLocalized(map: Record<string, string> | undefined, language: string): string {
  if (!map) return ''
  return map[language] ?? map['zh-CN'] ?? map.en ?? Object.values(map)[0] ?? ''
}

/** 取版本标题（按当前语言回退） */
export function pickHistoryTitle(entry: VersionHistoryEntry, language: string): string {
  return pickLocalized(entry.title, language)
}

/** 取版本正文 Markdown（按当前语言回退） */
export function pickHistoryContent(entry: VersionHistoryEntry, language: string): string {
  return pickLocalized(entry.content, language)
}

/** 按版本号查找历史条目（自动去除 v 前缀与 -beta 后缀） */
export function findHistoryEntry(
  file: VersionHistoryFile,
  version: string
): VersionHistoryEntry | undefined {
  const base = version.replace(/^v/i, '').split('-')[0]
  return file.versions.find((entry) => entry.version === base)
}

/**
 * 加载版本历史（`version_history.json`）
 *
 * 首次调用从后端读取本地嵌入内容，后续调用命中模块级缓存；
 * `refresh()` 强制重新读取。
 */
export function useVersionHistory(options?: { enabled?: boolean }) {
  const enabled = options?.enabled !== false
  const [state, setState] = useState<VersionHistoryState>(
    cachedHistory ? { status: 'done', data: cachedHistory } : { status: 'idle' }
  )

  const load = useCallback((force = false) => {
    setState((prev) => (force || prev.status !== 'done' ? { status: 'loading' } : prev))
    fetchVersionHistory(force)
      .then((data) => setState({ status: 'done', data }))
      .catch((err) => setState({ status: 'error', message: toIcodeError(err).message }))
  }, [])

  useEffect(() => {
    if (!enabled) return
    load()
  }, [enabled, load])

  const refresh = useCallback(() => load(true), [load])
  return { state, refresh }
}
