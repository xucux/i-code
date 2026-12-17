/**
 * 聊天模块渲染偏好（已停用 Markdown 开关）
 *
 * ## 变更说明（2026-12）
 *
 * 聊天气泡的 Markdown 渲染已改为**始终开启**，不再提供用户开关，
 * 因此原 `markdownEnabled` 偏好（localStorage 持久化）及其写入逻辑一并停用。
 * 下方保留历史实现（已注释）仅供追溯，不要重新启用。
 *
 * 如需恢复开关能力，请：
 * 1. 取消下方注释并恢复 `useChatPrefsStore` 导出；
 * 2. 在 `modules/chat/ui/message-list.tsx` 中恢复 `markdownEnabled` 判断；
 * 3. 在设置页恢复「聊天 → Markdown 渲染」开关项。
 */

// import { create } from 'zustand'
//
// /** localStorage 键名，与主题（`icode-theme`）、语言（`icode-locale`）保持同一命名风格 */
// const STORAGE_KEY = 'icode-chat-prefs'
//
// /** 聊天渲染偏好 */
// export interface ChatPrefs {
//   /** 助手气泡按 Markdown 渲染（标题/列表/代码块/表格等）；关闭后按纯文本原样显示 */
//   markdownEnabled: boolean
// }
//
// /** 默认偏好：默认开启 Markdown 渲染 */
// export const DEFAULT_CHAT_PREFS: ChatPrefs = {
//   markdownEnabled: true,
// }
//
// /** 从 localStorage 读取偏好；缺失或损坏时回退默认值 */
// function readPrefs(): ChatPrefs {
//   if (typeof window === 'undefined') return DEFAULT_CHAT_PREFS
//   try {
//     const raw = localStorage.getItem(STORAGE_KEY)
//     if (!raw) return DEFAULT_CHAT_PREFS
//     const parsed = JSON.parse(raw) as Partial<ChatPrefs> | null
//     if (!parsed || typeof parsed !== 'object') return DEFAULT_CHAT_PREFS
//     return {
//       markdownEnabled:
//         typeof parsed.markdownEnabled === 'boolean'
//           ? parsed.markdownEnabled
//           : DEFAULT_CHAT_PREFS.markdownEnabled,
//     }
//   } catch {
//     // 缓存被手工改坏或写入中断：静默回退默认值
//     return DEFAULT_CHAT_PREFS
//   }
// }
//
// interface ChatPrefsState extends ChatPrefs {
//   setMarkdownEnabled: (enabled: boolean) => void
// }
//
// export const useChatPrefsStore = create<ChatPrefsState>((set) => ({
//   ...readPrefs(),
//   setMarkdownEnabled: (markdownEnabled) => {
//     set({ markdownEnabled })
//     try {
//       localStorage.setItem(STORAGE_KEY, JSON.stringify({ markdownEnabled } satisfies ChatPrefs))
//     } catch {
//       // localStorage 不可用（隐私模式 / 配额满）：内存态生效，仅不持久化
//     }
//   },
// }))

export {}

