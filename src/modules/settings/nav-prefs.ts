/**
 * 左侧导航显示偏好（前端共享状态）
 *
 * `app_settings.show_vision_nav` / `show_community_nav` 决定是否在左侧导航栏
 * 展示「视觉生成」与「社区」入口。
 * 侧边栏布局（`components/layout/app-layout.tsx`）与设置页都需要读取/更新这些开关：
 * - 布局挂载时调用 `load()` 从后端读取一次；
 * - 设置页切换开关时调用对应 setter 立即同步，无需重新拉取设置。
 */

import { create } from 'zustand'
import { getSettings } from '@/hooks/use-settings'

interface NavPrefsState {
  /** 是否展示「视觉生成」导航入口（默认展示，与数据库迁移默认值一致） */
  showVisionNav: boolean
  /** 是否展示「社区」导航入口（默认展示） */
  showCommunityNav: boolean
  /** 是否已从后端加载过设置 */
  loaded: boolean
  /** 从后端读取导航偏好 */
  load: () => Promise<void>
  /** 更新「视觉生成」入口显隐（仅更新前端状态，持久化由调用方完成） */
  setShowVisionNav: (show: boolean) => void
  /** 更新「社区」入口显隐（仅更新前端状态，持久化由调用方完成） */
  setShowCommunityNav: (show: boolean) => void
}

export const useNavPrefsStore = create<NavPrefsState>((set) => ({
  showVisionNav: true,
  showCommunityNav: true,
  loaded: false,
  load: async () => {
    try {
      const settings = await getSettings()
      set({
        showVisionNav: settings.showVisionNav ?? true,
        showCommunityNav: settings.showCommunityNav ?? true,
        loaded: true,
      })
    } catch {
      // web 预览模式或后端不可用：保持默认展示
      set({ loaded: true })
    }
  },
  setShowVisionNav: (showVisionNav) => set({ showVisionNav, loaded: true }),
  setShowCommunityNav: (showCommunityNav) => set({ showCommunityNav, loaded: true }),
}))
