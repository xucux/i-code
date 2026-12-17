/**
 * 主题缩略 SVG 预览
 *
 * 用纯 SVG 绘制一张「应用窗口」示意（侧边栏 + 内容卡片 + 主色按钮），
 * 颜色取自各主题 CSS 变量的关键值，供设置页主题选择器直观展示主题观感。
 * 不依赖当前生效主题的 CSS 变量，因此可同时展示全部主题的配色。
 */
import type { AppTheme } from '@/modules/theme/types'
import { cn } from '@/lib/utils'

interface ThemePreviewColors {
  background: string
  sidebar: string
  card: string
  border: string
  foreground: string
  muted: string
  primary: string
}

/** 各主题的关键色（与 `modules/theme/themes/*.css` 保持一致） */
const THEME_PREVIEW_COLORS: Record<AppTheme, ThemePreviewColors> = {
  light: {
    background: 'hsl(0 0% 100%)',
    sidebar: 'hsl(0 0% 98%)',
    card: 'hsl(0 0% 100%)',
    border: 'hsl(214.3 31.8% 91.4%)',
    foreground: 'hsl(222.2 84% 4.9%)',
    muted: 'hsl(210 40% 96.1%)',
    primary: 'hsl(222.2 47.4% 11.2%)',
  },
  dark: {
    background: 'hsl(222.2 84% 4.9%)',
    sidebar: 'hsl(240 5.9% 10%)',
    card: 'hsl(222.2 84% 4.9%)',
    border: 'hsl(217.2 32.6% 17.5%)',
    foreground: 'hsl(210 40% 98%)',
    muted: 'hsl(217.2 32.6% 17.5%)',
    primary: 'hsl(210 40% 98%)',
  },
  'claude-light': {
    background: 'hsl(30 25% 98%)',
    sidebar: 'hsl(30 20% 97%)',
    card: 'hsl(30 20% 99%)',
    border: 'hsl(30 15% 88%)',
    foreground: 'hsl(30 10% 10%)',
    muted: 'hsl(30 15% 94%)',
    primary: 'hsl(25 75% 47%)',
  },
  'claude-dark': {
    background: 'hsl(30 12% 9%)',
    sidebar: 'hsl(30 12% 8%)',
    card: 'hsl(30 12% 11%)',
    border: 'hsl(30 10% 20%)',
    foreground: 'hsl(30 15% 92%)',
    muted: 'hsl(30 10% 17%)',
    primary: 'hsl(25 78% 58%)',
  },
  'deepseek-light': {
    background: 'hsl(210 20% 98%)',
    sidebar: 'hsl(210 20% 97%)',
    card: 'hsl(210 20% 99%)',
    border: 'hsl(210 18% 88%)',
    foreground: 'hsl(210 25% 12%)',
    muted: 'hsl(210 18% 94%)',
    primary: 'hsl(200 85% 45%)',
  },
  'deepseek-dark': {
    background: 'hsl(210 25% 8%)',
    sidebar: 'hsl(210 25% 7%)',
    card: 'hsl(210 22% 10%)',
    border: 'hsl(210 18% 18%)',
    foreground: 'hsl(210 20% 92%)',
    muted: 'hsl(210 18% 16%)',
    primary: 'hsl(190 85% 55%)',
  },
  'nvidia-light': {
    background: 'hsl(0 0% 100%)',
    sidebar: 'hsl(142 50% 98%)',
    card: 'hsl(0 0% 100%)',
    border: 'hsl(142 30% 90%)',
    foreground: 'hsl(142 30% 8%)',
    muted: 'hsl(142 45% 96%)',
    primary: 'hsl(142 100% 36%)',
  },
  'nvidia-dark': {
    background: 'hsl(0 0% 5%)',
    sidebar: 'hsl(0 0% 4%)',
    card: 'hsl(0 0% 7%)',
    border: 'hsl(0 0% 16%)',
    foreground: 'hsl(0 0% 94%)',
    muted: 'hsl(0 0% 12%)',
    primary: 'hsl(142 95% 42%)',
  },
  'mint-light': {
    background: 'hsl(160 30% 98%)',
    sidebar: 'hsl(160 35% 97%)',
    card: 'hsl(160 30% 99%)',
    border: 'hsl(160 25% 88%)',
    foreground: 'hsl(165 35% 10%)',
    muted: 'hsl(160 35% 94%)',
    primary: 'hsl(160 80% 36%)',
  },
  'mint-dark': {
    background: 'hsl(168 25% 7%)',
    sidebar: 'hsl(168 25% 6%)',
    card: 'hsl(168 22% 9%)',
    border: 'hsl(168 18% 18%)',
    foreground: 'hsl(160 25% 92%)',
    muted: 'hsl(168 18% 15%)',
    primary: 'hsl(160 65% 55%)',
  },
}

export interface ThemePreviewProps {
  theme: AppTheme
  className?: string
}

/**
 * 主题缩略 SVG 概览
 *
 * 绘制示意窗口：左侧导航栏（含 3 个菜单点，首个为主色高亮）、
 * 顶部标题条、内容区卡片与主色按钮。
 */
export function ThemePreview({ theme, className }: ThemePreviewProps) {
  const c = THEME_PREVIEW_COLORS[theme]
  return (
    <svg
      viewBox="0 0 96 56"
      className={cn('block h-auto w-full', className)}
      role="img"
      aria-hidden="true"
    >
      {/* 窗口背景 */}
      <rect x="0.5" y="0.5" width="95" height="55" rx="6" fill={c.background} stroke={c.border} />
      {/* 左侧导航栏 */}
      <path
        d="M6.5 0.5H18V55.5H6.5A6 6 0 0 1 0.5 49.5V6.5A6 6 0 0 1 6.5 0.5Z"
        fill={c.sidebar}
        stroke={c.border}
      />
      {/* 导航栏图标示意：首个为主色激活态 */}
      <rect x="5" y="9" width="8" height="6" rx="1.5" fill={c.primary} opacity="0.9" />
      <rect x="5" y="19" width="8" height="4" rx="1.5" fill={c.muted} />
      <rect x="5" y="27" width="8" height="4" rx="1.5" fill={c.muted} />
      <rect x="5" y="35" width="8" height="4" rx="1.5" fill={c.muted} />
      {/* 顶部标题条 */}
      <rect x="24" y="7" width="26" height="4" rx="2" fill={c.foreground} opacity="0.75" />
      {/* 内容卡片 */}
      <rect x="24" y="17" width="64" height="30" rx="3" fill={c.card} stroke={c.border} />
      {/* 卡片内文本行 */}
      <rect x="29" y="23" width="30" height="3" rx="1.5" fill={c.foreground} opacity="0.55" />
      <rect x="29" y="29" width="44" height="2.5" rx="1.25" fill={c.muted} />
      <rect x="29" y="34" width="38" height="2.5" rx="1.25" fill={c.muted} />
      {/* 主色按钮 */}
      <rect x="29" y="40" width="16" height="5" rx="2" fill={c.primary} />
      {/* 右上角强调色圆点 */}
      <circle cx="82" cy="9" r="2.2" fill={c.primary} opacity="0.85" />
    </svg>
  )
}

/** 导出主题预览色表，供其他组件（如预览页）复用 */
export { THEME_PREVIEW_COLORS }
