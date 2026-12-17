/**
 * 主题族与明暗态工具
 *
 * 主题由「主题族 + 明暗态」组合而成：
 * - 主题族（5 个）：`default`（默认）/ `claude` / `deepseek` / `nvidia` / `mint`（薄荷）
 * - 明暗态：`light` / `dark`
 *
 * 存储与 CSS 类名仍使用组合后的字符串（如 `mint-dark`、`claude-light`），
 * 保持与历史数据库值和 CSS 变量文件兼容。
 */
import type { AppTheme } from '@/modules/theme/types'

/** 主题族标识 */
export type ThemeFamily = 'default' | 'claude' | 'deepseek' | 'nvidia' | 'mint'

/** 明暗态 */
export type ThemeMode = 'light' | 'dark'

/** 全部主题族（顺序即 UI 展示顺序） */
export const THEME_FAMILIES: ThemeFamily[] = ['default', 'claude', 'deepseek', 'nvidia', 'mint']

/** 主题族对应的 CSS 类名前缀（`default` 族无前缀，对应 `theme-light` / `theme-dark`） */
const FAMILY_PREFIX: Record<ThemeFamily, string> = {
  default: '',
  claude: 'claude-',
  deepseek: 'deepseek-',
  nvidia: 'nvidia-',
  mint: 'mint-',
}

/** 由主题族 + 明暗态组合出 AppTheme */
export function composeTheme(family: ThemeFamily, mode: ThemeMode): AppTheme {
  return `${FAMILY_PREFIX[family]}${mode}` as AppTheme
}

/** 从 AppTheme 中解析出主题族与明暗态 */
export function parseTheme(theme: AppTheme): { family: ThemeFamily; mode: ThemeMode } {
  const mode: ThemeMode = theme.includes('dark') ? 'dark' : 'light'
  if (theme.startsWith('claude-')) return { family: 'claude', mode }
  if (theme.startsWith('deepseek-')) return { family: 'deepseek', mode }
  if (theme.startsWith('nvidia-')) return { family: 'nvidia', mode }
  if (theme.startsWith('mint-')) return { family: 'mint', mode }
  return { family: 'default', mode }
}

/** 判断主题是否为深色态 */
export function isDarkTheme(theme: AppTheme): boolean {
  return theme.includes('dark')
}

/** 主题族的 i18n key（对应 `theme.<key>`） */
export const THEME_FAMILY_LABEL_KEY: Record<ThemeFamily, string> = {
  default: 'theme.defaultFamily',
  claude: 'theme.claudeFamily',
  deepseek: 'theme.deepseekFamily',
  nvidia: 'theme.nvidiaFamily',
  mint: 'theme.mintFamily',
}

/**
 * 切换主题族（保留当前明暗态）
 */
export function switchThemeFamily(theme: AppTheme, family: ThemeFamily): AppTheme {
  const { mode } = parseTheme(theme)
  return composeTheme(family, mode)
}

/**
 * 切换明暗态（保留当前主题族）
 */
export function switchThemeMode(theme: AppTheme, mode: ThemeMode): AppTheme {
  const { family } = parseTheme(theme)
  return composeTheme(family, mode)
}
