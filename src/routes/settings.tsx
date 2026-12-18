import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from '@/modules/i18n/use-translation'
import { useTheme } from '@/modules/theme/use-theme'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { getSettings, getLogDir, getConfigDir, updateSettings, openDirectory } from '@/hooks/use-settings'
import { getSlotsConfig, setSlotsConfig } from '@/hooks/use-virtual-provider-mutation'
import { clearCallStats } from '@/hooks/use-call-records-mutation'
import { toIcodeError } from '@/core/errors'
import { UniversalPasswordCard } from '@/modules/secret/ui/universal-password-card'
import type { AppSettingsDto, GlobalProxyConfig, LogLevel, TitleBarInfoConfig } from '@/modules/settings/types'
import type { VirtualSlotsConfigDto } from '@/modules/virtual-provider/types'
import { DEFAULT_TITLEBAR_INFO_CONFIG, LOG_LEVEL_OPTIONS, DEFAULT_UPDATE_MIRROR_URL } from '@/modules/settings/types'
import type { BackupSettings } from '@/modules/backup/types'
import { ScrollPage } from '@/components/ui/scroll-page'
import { useAvailableHeight } from '@/hooks/use-available-height'
import { enable as autostartEnable, disable as autostartDisable } from '@tauri-apps/plugin-autostart'
import { DateTimeRangePicker } from '@/components/ui/date-time-range-picker'
import type { DateRange } from 'react-day-picker'
import { UpdateTab } from '@/modules/settings/ui/update-tab'
import { usePreviewStore } from '@/components/preview/preview-store'
import { ThemePreview } from '@/modules/theme/ui/theme-preview'
import {
  composeTheme,
  parseTheme,
  THEME_FAMILIES,
  THEME_FAMILY_LABEL_KEY,
} from '@/modules/theme/theme-utils'
import type { ThemeFamily, ThemeMode } from '@/modules/theme/theme-utils'
import { useNavPrefsStore } from '@/modules/settings/nav-prefs'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

/** 设置页顶部 Tab 标识 */
type SettingsTab = 'appearance' | 'network' | 'system' | 'data' | 'update' | 'about'

/** 顶部 Tab 配置（labelKey 对应 i18n `settings.tabs.*`） */
const SETTINGS_TABS: { value: SettingsTab; labelKey: string; icon: string }[] = [
  { value: 'appearance', labelKey: 'settings.tabs.appearance', icon: 'fa-solid fa-paintbrush' },
  { value: 'network', labelKey: 'settings.tabs.network', icon: 'fa-solid fa-network-wired' },
  { value: 'system', labelKey: 'settings.tabs.system', icon: 'fa-solid fa-sliders' },
  { value: 'data', labelKey: 'settings.tabs.data', icon: 'fa-solid fa-database' },
  { value: 'update', labelKey: 'settings.tabs.update', icon: 'fa-solid fa-cloud-arrow-down' },
  { value: 'about', labelKey: 'settings.tabs.about', icon: 'fa-solid fa-circle-info' },
]

/**
 * 设置页面
 *
 * 集成主题、语言、网络、更新镜像源、导航显隐、日志、安全、数据与关于等设置。
 * 顶部使用 Tab 分区，避免长列表滚动查找。
 */
function SettingsPage() {
  const { t, i18n } = useTranslation()
  const { theme, setTheme } = useTheme()

  // 组件预览入口：默认隐藏，「关于和更新」标题 icon 连击 5 次后展示
  const previewVisible = usePreviewStore((s) => s.visible)
  const setPreviewVisible = usePreviewStore((s) => s.setVisible)
  const aboutIconClicks = useRef(0)

  // 连击「关于和更新」标题 icon：满 5 次展示组件预览入口，已展示时点击则隐藏
  const handleAboutIconClick = () => {
    if (previewVisible) {
      setPreviewVisible(false)
      aboutIconClicks.current = 0
      return
    }
    aboutIconClicks.current += 1
    if (aboutIconClicks.current >= 5) {
      aboutIconClicks.current = 0
      setPreviewVisible(true)
      toast.success(t('settings.about.previewUnlocked'))
    }
  }

  const [settings, setSettings] = useState<AppSettingsDto | null>(null)

  const [globalProxyEnabled, setGlobalProxyEnabled] = useState(false)
  const [proxyType, setProxyType] = useState<'direct' | 'system' | 'http' | 'socks'>('http')
  const [proxyUrl, setProxyUrl] = useState('')
  // 已保存的代理配置，用于 dirty 检测（决定保存按钮是否可用）
  const [savedProxyType, setSavedProxyType] = useState<'direct' | 'system' | 'http' | 'socks'>('http')
  const [savedProxyUrl, setSavedProxyUrl] = useState('')

  const [titlebarInfo, setTitlebarInfo] = useState<TitleBarInfoConfig>(DEFAULT_TITLEBAR_INFO_CONFIG)
  const [autoStartEnabled, setAutoStartEnabled] = useState(false)
  const [logLevel, setLogLevel] = useState<LogLevel>('info')
  const [logDir, setLogDir] = useState('')
  const [configDir, setConfigDir] = useState('')
  const [clearDateRange, setClearDateRange] = useState<DateRange | undefined>(undefined)

  // 虚拟供应商一键生成数据源配置
  const [slotsConfig, setSlotsConfigState] = useState<VirtualSlotsConfigDto | null>(null)
  const [slotsUrl, setSlotsUrl] = useState('')

  // 顶部 Tab 当前值
  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance')

  // 左侧导航「视觉生成」/「社区」显示开关
  const showVisionNav = useNavPrefsStore((s) => s.showVisionNav)
  const setShowVisionNav = useNavPrefsStore((s) => s.setShowVisionNav)
  const showCommunityNav = useNavPrefsStore((s) => s.showCommunityNav)
  const setShowCommunityNav = useNavPrefsStore((s) => s.setShowCommunityNav)

  // 测量 Tab 内容区可用高度（直接测量内容 wrapper 自身，避免手工加减漏项）
  const [contentHeight, contentRef] = useAvailableHeight()

  // 加载应用设置
  useEffect(() => {
    let cancelled = false
    getSettings()
      .then((s) => {
        if (cancelled) return
        setSettings(s)
        setGlobalProxyEnabled(s.globalProxyEnabled ?? false)
        setProxyType(s.globalProxy?.type ?? 'http')
        setProxyUrl(s.globalProxy?.url ?? '')
        setSavedProxyType(s.globalProxy?.type ?? 'http')
        setSavedProxyUrl(s.globalProxy?.url ?? '')
        setTitlebarInfo(s.titlebarInfo ?? DEFAULT_TITLEBAR_INFO_CONFIG)
        setAutoStartEnabled(s.autoStartEnabled ?? false)
        setLogLevel(s.logLevel ?? 'info')
      })
      .catch(() => {
        // web 预览模式下 Tauri 命令不可用，使用空默认值
        if (cancelled) return
        setSettings({
          theme: 'dark',
          locale: 'zh-CN',
          globalProxyEnabled: false,
          storeSecretsInKeychain: false,
          titlebarInfo: DEFAULT_TITLEBAR_INFO_CONFIG,
          titlebarInfoJson: '',
          backupSettings: {
            defaultFormat: 'zip',
            enableSafetyBackupBeforeRestore: true,
          } as BackupSettings,
          autoStartEnabled: false,
          gatewayLastRunning: false,
          logLevel: 'info',
          updateMirrorEnabled: true,
          updateMirrorUrl: DEFAULT_UPDATE_MIRROR_URL,
          updateSource: 'mirror',
          updateProxyUrl: '',
          showVisionNav: true,
          showCommunityNav: true,
        })
      })

    // 单独获取日志目录；web 预览模式下该命令不可用，静默忽略
    getLogDir()
      .then((dir) => {
        if (!cancelled) setLogDir(dir)
      })
      .catch(() => {
        // web 预览模式下 Tauri 命令不可用，保持为空
      })

    // 单独获取应用配置目录（与数据库同目录）；web 预览模式下静默忽略
    getConfigDir()
      .then((dir) => {
        if (!cancelled) setConfigDir(dir)
      })
      .catch(() => {
        // web 预览模式下 Tauri 命令不可用，保持为空
      })

    // 读取虚拟供应商一键生成数据源配置；web 预览模式下静默忽略
    getSlotsConfig()
      .then((cfg) => {
        if (cancelled) return
        setSlotsConfigState(cfg)
        setSlotsUrl(cfg.dataSourceUrl)
      })
      .catch(() => {
        // web 预览模式下 Tauri 命令不可用，保持为空
      })

    return () => { cancelled = true }
  }, [])

  // 提交部分更新（configKey 允许传 null 表示清空）
  // 返回 boolean 表示是否成功，供调用方决定后续动作（如更新 dirty 状态）
  const patchSettings = async (patch: Omit<Partial<AppSettingsDto>, 'configKey'> & { configKey?: string | null }): Promise<boolean> => {
    if (!settings) return false
    try {
      const updated = await updateSettings(patch)
      setSettings(updated)
      return true
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('更新设置失败', err)
      toast.error(String(err))
      return false
    }
  }

  // 切换开机自启开关：同步 DB 用户意图与系统实际注册状态
  // - 关闭时若遇到"系统找不到指定的文件 (os error 2)"类错误，说明系统侧已无注册项，
  //   与期望状态一致，静默处理不报错（修复软件更新后路径变更导致的报错）
  // - 启用失败时回滚 UI 与 DB，避免状态不一致
  const handleToggleAutoStart = async (v: boolean) => {
    setAutoStartEnabled(v)
    await patchSettings({ autoStartEnabled: v })
    try {
      if (v) {
        await autostartEnable()
      } else {
        await autostartDisable()
      }
    } catch (e) {
      const msg = String(e)
      // 跨平台"文件/注册表值不存在"特征：
      //   Windows: "系统找不到指定的文件。 (os error 2)"
      //   Linux:   "No such file or directory (os error 2)"
      const isNotFound =
        msg.includes('os error 2') ||
        msg.includes('系统找不到') ||
        msg.includes('cannot find') ||
        msg.includes('No such file') ||
        msg.includes('not found')
      if (v) {
        // 启用失败：回滚 UI 与 DB 到关闭状态
        setAutoStartEnabled(false)
        await patchSettings({ autoStartEnabled: false })
        toast.error(t('settings.autoStartEnableFailed', { error: msg }))
      } else if (!isNotFound) {
        // 关闭失败且非"已无注册项"类错误，正常提示
        toast.error(t('settings.autoStartDisableFailed', { error: msg }))
      }
      // 关闭时遇到"已无注册项"错误：静默处理（系统状态已与期望一致）
    }
  }

  // 保存代理配置（统一提交，避免每次输入都触发保存）
  // 仅当本地与已保存值不一致（dirty）时才可点击
  const handleSaveProxy = async () => {
    const ok = await patchSettings({ globalProxy: { type: proxyType, url: proxyUrl } as GlobalProxyConfig })
    if (ok) {
      setSavedProxyType(proxyType)
      setSavedProxyUrl(proxyUrl)
      toast.success(t('settings.proxySaveSuccess'))
    }
  }

  // 保存虚拟供应商一键生成数据源 URL（空字符串表示清空，恢复默认）
  const handleSaveSlotsConfig = async () => {
    try {
      const cfg = await setSlotsConfig({ dataSourceUrl: slotsUrl.trim() })
      setSlotsConfigState(cfg)
      setSlotsUrl(cfg.dataSourceUrl)
      toast.success(t('settings.virtualSlots.saveSuccess'))
    } catch (err) {
      toast.error(toIcodeError(err).message)
    }
  }

  // 恢复默认数据源（写入空字符串）
  const handleRestoreSlotsConfig = async () => {
    try {
      const cfg = await setSlotsConfig({ dataSourceUrl: '' })
      setSlotsConfigState(cfg)
      setSlotsUrl('')
      toast.success(t('settings.virtualSlots.restoreSuccess'))
    } catch (err) {
      toast.error(toIcodeError(err).message)
    }
  }

  // 切换标题栏信息项展示
  const toggleTitlebarInfo = async (key: keyof TitleBarInfoConfig) => {
    const next = { ...titlebarInfo, [key]: !titlebarInfo[key] }
    setTitlebarInfo(next)
    await patchSettings({ titlebarInfo: next })
  }

  // 切换主题族（保留当前明暗态）
  const handleSelectThemeFamily = (family: ThemeFamily) => {
    const next = composeTheme(family, parseTheme(theme).mode)
    setTheme(next)
    void patchSettings({ theme: next as AppSettingsDto['theme'] })
  }

  // 切换明暗态（保留当前主题族）
  const handleSelectThemeMode = (mode: ThemeMode) => {
    const next = composeTheme(parseTheme(theme).family, mode)
    setTheme(next)
    void patchSettings({ theme: next as AppSettingsDto['theme'] })
  }

  // 切换左侧导航「视觉生成」入口显隐（立即持久化并同步共享状态）
  const handleToggleVisionNav = async (show: boolean) => {
    setShowVisionNav(show)
    await patchSettings({ showVisionNav: show })
  }

  // 切换左侧导航「社区」入口显隐（立即持久化并同步共享状态）
  const handleToggleCommunityNav = async (show: boolean) => {
    setShowCommunityNav(show)
    await patchSettings({ showCommunityNav: show })
  }

  const currentThemeMode: ThemeMode = parseTheme(theme).mode

  const languages = [
    { key: 'zh-CN', label: t('locale.zhCN') },
    { key: 'zh-TW', label: t('locale.zhTW') },
    { key: 'en', label: t('locale.en') },
    { key: 'ja', label: t('locale.ja') },
  ] as const

  const currentLanguage = i18n.language ?? 'zh-CN'

  const handleLanguageChange = (lang: string) => {
    void i18n.changeLanguage(lang)
    void patchSettings({ locale: lang as AppSettingsDto['locale'] })
  }

  return (
    <div className="flex h-full flex-col p-6 pb-4">
      <div className="mb-3 shrink-0">
        <h1 className="text-lg font-semibold">{t('settings.title')}</h1>
      </div>

      {/* 顶部 Tab 导航 */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as SettingsTab)}
        className="shrink-0"
      >
        <TabsList className="h-9 w-full justify-start gap-1 bg-muted/50 p-1">
          {SETTINGS_TABS.map((tab) => (
            <TabsTrigger
              key={tab.value}
              value={tab.value}
              className="h-7 gap-1.5 px-2.5 text-xs"
            >
              <i className={cn(tab.icon, 'text-[11px]')} />
              {t(tab.labelKey)}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {/* Tab 内容区：flex-1 定尺寸后直接测量自身高度，再传给 ScrollPage */}
      <div ref={contentRef} className="mt-3 min-h-0 flex-1 overflow-hidden">
        <ScrollPage
          style={{ height: contentHeight || undefined }}
          scrollbarVisible="auto"
          variant="borderless"
        >
          <div className="mx-auto space-y-4">
            {/* ===== 外观 ===== */}
            {activeTab === 'appearance' && (
              <>
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">
                      <i className={cn('fa-solid fa-paintbrush mr-2 text-muted-foreground')} />
                      {t('settings.appearance')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label className="text-sm">{t('theme.title')}</Label>
                      <div className="grid grid-cols-5 gap-2">
                        {THEME_FAMILIES.map((family) => {
                          const previewTheme = composeTheme(family, currentThemeMode)
                          const activeFamily = parseTheme(theme).family === family
                          return (
                            <button
                              key={family}
                              type="button"
                              onClick={() => handleSelectThemeFamily(family)}
                              className={cn(
                                'group flex flex-col gap-1.5 rounded-md border p-2 text-left text-xs transition-colors',
                                activeFamily
                                  ? 'border-primary bg-primary/5 text-primary'
                                  : 'hover:bg-muted/50'
                              )}
                            >
                              {/* 主题缩略 SVG 概览（按当前明暗态预览） */}
                              <ThemePreview theme={previewTheme} className="rounded-[4px]" />
                              <span className="flex items-center justify-between gap-1">
                                <span className="truncate">{t(THEME_FAMILY_LABEL_KEY[family])}</span>
                                {activeFamily && (
                                  <i className="fa-solid fa-circle-check shrink-0 text-[10px]" />
                                )}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                      <div className="flex items-center justify-between gap-4 rounded-md border p-2.5">
                        <div className="flex items-center gap-2">
                          <i
                            className={cn(
                              'size-3.5 text-muted-foreground',
                              currentThemeMode === 'dark' ? 'fa-solid fa-moon' : 'fa-solid fa-sun'
                            )}
                          />
                          <Label className="text-xs">{t('theme.modeLabel')}</Label>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              'text-xs',
                              currentThemeMode === 'light'
                                ? 'text-primary'
                                : 'text-muted-foreground'
                            )}
                          >
                            {t('theme.modeLight')}
                          </span>
                          <Switch
                            checked={currentThemeMode === 'dark'}
                            onCheckedChange={(checked) =>
                              handleSelectThemeMode(checked ? 'dark' : 'light')
                            }
                          />
                          <span
                            className={cn(
                              'text-xs',
                              currentThemeMode === 'dark'
                                ? 'text-primary'
                                : 'text-muted-foreground'
                            )}
                          >
                            {t('theme.modeDark')}
                          </span>
                        </div>
                      </div>
                    </div>

                    <Separator />

                    <div className="space-y-2">
                      <Label className="text-sm">{t('locale.title')}</Label>
                      <div className="flex gap-2">
                        {languages.map(({ key, label }) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => handleLanguageChange(key)}
                            className={cn(
                              'rounded-md border px-3 py-2 text-xs transition-colors',
                              currentLanguage === key
                                ? 'border-primary bg-primary/5 text-primary'
                                : 'hover:bg-muted/50'
                            )}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* 标题栏信息配置：5 个开关尽量排成一行，窗口变窄时自动换行 */}
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">
                      <i className={cn('fa-solid fa-window-maximize mr-2 text-muted-foreground')} />
                      {t('settings.titlebarInfo.title')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <p className="text-muted-foreground text-xs">
                      {t('settings.titlebarInfo.description')}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {([
                        { key: 'showTokens' as const, labelKey: 'settings.titlebarInfo.tokens', icon: 'fa-coins' },
                        { key: 'showRpm' as const, labelKey: 'settings.titlebarInfo.rpm', icon: 'fa-bolt' },
                        { key: 'showLatency' as const, labelKey: 'settings.titlebarInfo.latency', icon: 'fa-clock' },
                        { key: 'showMemory' as const, labelKey: 'settings.titlebarInfo.memory', icon: 'fa-memory' },
                        { key: 'showGatewayStatus' as const, labelKey: 'settings.titlebarInfo.gatewayStatus', icon: 'fa-server' },
                      ]).map(({ key, labelKey, icon }) => (
                        <div
                          key={key}
                          className="flex min-w-[6.5rem] flex-1 items-center justify-between gap-2 rounded-md border p-2"
                        >
                          <Label
                            className={cn(
                              'flex min-w-0 items-center gap-1.5 whitespace-nowrap text-xs',
                              !titlebarInfo[key] && 'opacity-50'
                            )}
                          >
                            <i className={cn('fa-solid shrink-0', icon, 'size-3.5')} />
                            {t(labelKey)}
                          </Label>
                          <Switch
                            className="shrink-0"
                            checked={titlebarInfo[key]}
                            onCheckedChange={() => void toggleTitlebarInfo(key)}
                          />
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                {/* 左侧导航显示 */}
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">
                      <i className={cn('fa-solid fa-bars mr-2 text-muted-foreground')} />
                      {t('settings.navigation.title')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex items-center justify-between gap-4 rounded-md border p-2.5">
                      <div className="flex items-center gap-2">
                        <i className="fa-solid fa-wand-magic-sparkles size-3.5 text-muted-foreground" />
                        <div className="space-y-0.5">
                          <Label className="text-xs">{t('settings.navigation.visionGeneration')}</Label>
                          <p className="text-muted-foreground text-[11px]">
                            {t('settings.navigation.visionGenerationDescription')}
                          </p>
                        </div>
                      </div>
                      <Switch
                        checked={showVisionNav}
                        onCheckedChange={(v) => void handleToggleVisionNav(v)}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-4 rounded-md border p-2.5">
                      <div className="flex items-center gap-2">
                        <i className="fa-solid fa-users size-3.5 text-muted-foreground" />
                        <div className="space-y-0.5">
                          <Label className="text-xs">{t('settings.navigation.community')}</Label>
                          <p className="text-muted-foreground text-[11px]">
                            {t('settings.navigation.communityDescription')}
                          </p>
                        </div>
                      </div>
                      <Switch
                        checked={showCommunityNav}
                        onCheckedChange={(v) => void handleToggleCommunityNav(v)}
                      />
                    </div>
                  </CardContent>
                </Card>
              </>
            )}

            {/* ===== 网络 ===== */}
            {activeTab === 'network' && (
              <>
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">
                      <i className={cn('fa-solid fa-network-wired mr-2 text-muted-foreground')} />
                      {t('settings.network.title')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <Label className="text-sm">{t('settings.globalProxy')}</Label>
                        <p className="text-muted-foreground text-xs">{t('settings.globalProxyDescription')}</p>
                      </div>
                      <Switch
                        checked={globalProxyEnabled}
                        onCheckedChange={(v) => {
                          setGlobalProxyEnabled(v)
                          void patchSettings({ globalProxyEnabled: v })
                        }}
                      />
                    </div>
                    {globalProxyEnabled && (
                      <>
                        <Separator />
                        <div className="space-y-3">
                          <div className="flex items-center gap-3">
                            <Label className="text-sm shrink-0">{t('settings.proxyType')}</Label>
                            <Select value={proxyType} onValueChange={(v) => {
                              setProxyType(v as 'direct' | 'system' | 'http' | 'socks')
                            }}>
                              <SelectTrigger className="h-8 w-32 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="direct">{t('settings.proxyTypeDirect')}</SelectItem>
                                <SelectItem value="system">{t('settings.proxyTypeSystem')}</SelectItem>
                                <SelectItem value="http">{t('settings.proxyTypeHttp')}</SelectItem>
                                <SelectItem value="socks">{t('settings.proxyTypeSocks')}</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          {(proxyType === 'http' || proxyType === 'socks') && (
                            <div className="flex items-center gap-3">
                              <Label className="text-sm shrink-0">{t('settings.proxyUrl')}</Label>
                              <Input
                                className="h-8 text-xs"
                                placeholder={proxyType === 'socks' ? 'socks5://user:pass@127.0.0.1:1080' : 'http://user:pass@127.0.0.1:7890'}
                                value={proxyUrl}
                                onChange={(e) => setProxyUrl(e.target.value)}
                              />
                            </div>
                          )}
                          {/* 保存按钮：仅当本地配置与已保存值不一致（dirty）时可用 */}
                          <div className="flex justify-end">
                            <Button
                              size="sm"
                              className="h-7 text-xs"
                              disabled={proxyType === savedProxyType && proxyUrl === savedProxyUrl}
                              onClick={() => void handleSaveProxy()}
                            >
                              <i className="fa-solid fa-floppy-disk mr-1.5 text-xs" />
                              {t('common.save')}
                            </Button>
                          </div>
                        </div>
                      </>
                    )}
                  </CardContent>
                </Card>
              </>
            )}

            {/* ===== 更新 ===== */}
            {activeTab === 'update' && <UpdateTab />}

            {/* ===== 系统 ===== */}
            {activeTab === 'system' && (
              <>
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">
                      <i className={cn('fa-solid fa-file-lines mr-2 text-muted-foreground')} />
                      {t('settings.logLevel.title')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <Label className="text-sm">{t('settings.logLevel.label')}</Label>
                        <p className="text-muted-foreground text-xs">{t('settings.logLevel.description')}</p>
                      </div>
                      <Select
                        value={logLevel}
                        onValueChange={(v) => {
                          const next = v as LogLevel
                          setLogLevel(next)
                          void patchSettings({ logLevel: next })
                        }}
                      >
                        <SelectTrigger className="h-8 w-32 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {LOG_LEVEL_OPTIONS.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>
                              {t(opt.labelKey)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {logDir && (
                      <div className="rounded-md bg-muted/50 px-3 py-2">
                        <p className="text-muted-foreground text-xs break-all">
                          {t('settings.logLevel.fileLocation', { path: logDir })}
                        </p>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* 通用密码 */}
                <UniversalPasswordCard
                  configKey={settings?.configKey}
                  onChange={async (configKey) => {
                    await patchSettings({ configKey })
                  }}
                />

                {/* 开机自启 */}
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">
                      <i className={cn('fa-solid fa-power-off mr-2 text-muted-foreground')} />
                      {t('settings.autoStart.title')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <Label className="text-sm">{t('settings.autoStart.label')}</Label>
                        <p className="text-muted-foreground text-xs">{t('settings.autoStart.description')}</p>
                      </div>
                      <Switch
                        checked={autoStartEnabled}
                        onCheckedChange={(v) => void handleToggleAutoStart(v)}
                      />
                    </div>
                  </CardContent>
                </Card>

                {/* 虚拟供应商一键生成数据源 */}
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">
                      <i className={cn('fa-solid fa-wand-magic-sparkles mr-2 text-muted-foreground')} />
                      {t('settings.virtualSlots.title')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <p className="text-muted-foreground text-xs">
                      {t('settings.virtualSlots.description')}
                    </p>
                    <div className="space-y-2">
                      <Label className="text-sm">{t('settings.virtualSlots.dataSourceUrl')}</Label>
                      <div className="flex items-center gap-2">
                        <Input
                          className="h-8 flex-1 font-mono text-xs"
                          placeholder={slotsConfig?.defaultUrl ?? ''}
                          value={slotsUrl}
                          onChange={(e) => setSlotsUrl(e.target.value)}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 shrink-0 text-xs"
                          disabled={!slotsConfig || slotsConfig.useDefault}
                          onClick={() => void handleRestoreSlotsConfig()}
                          title={t('settings.virtualSlots.restoreDefault')}
                        >
                          <i className="fa-solid fa-rotate-left mr-1.5 text-xs" />
                          {t('settings.virtualSlots.restoreDefault')}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          className="h-8 shrink-0 text-xs"
                          disabled={!slotsConfig || slotsUrl.trim() === slotsConfig.dataSourceUrl}
                          onClick={() => void handleSaveSlotsConfig()}
                        >
                          <i className="fa-solid fa-floppy-disk mr-1.5 text-xs" />
                          {t('common.save')}
                        </Button>
                      </div>
                      {slotsConfig && !slotsConfig.useDefault && (
                        <p className="text-muted-foreground text-xs break-all">
                          {t('settings.virtualSlots.defaultUrl')}：{slotsConfig.defaultUrl}
                        </p>
                      )}
                      {slotsConfig && (
                        <p className="text-muted-foreground text-xs break-all">
                          {t('settings.virtualSlots.effectiveUrl')}：{slotsConfig.effectiveUrl}
                        </p>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </>
            )}

            {/* ===== 数据 ===== */}
            {activeTab === 'data' && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">
                    <i className={cn('fa-solid fa-trash-can mr-2 text-muted-foreground')} />
                    {t('settings.dataManagement.title')}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="text-muted-foreground text-xs">
                    {t('settings.dataManagement.description')}
                  </p>

                  {/* 一键清空全部 */}
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label className="text-sm">{t('settings.dataManagement.clearAll')}</Label>
                      <p className="text-muted-foreground text-xs">{t('settings.dataManagement.clearAllDescription')}</p>
                    </div>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="destructive" size="sm" className="text-xs">
                          {t('settings.dataManagement.clearAll')}
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>{t('settings.dataManagement.confirmTitle')}</AlertDialogTitle>
                          <AlertDialogDescription>
                            {t('settings.dataManagement.confirmAllDescription')}
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => {
                              void clearCallStats().then((count) => {
                                toast.success(t('settings.dataManagement.clearSuccess', { count }))
                              }).catch((err) => {
                                toast.error(String(err))
                              })
                            }}
                          >
                            {t('common.confirm')}
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>

                  <Separator />

                  {/* 按时间范围清空 */}
                  <div className="space-y-3">
                    <Label className="text-sm">{t('settings.dataManagement.clearByRange')}</Label>
                    <div className="flex items-center gap-3">
                      <DateTimeRangePicker
                        value={clearDateRange}
                        onChange={setClearDateRange}
                        placeholder={t('settings.dataManagement.startAt')}
                      />
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="outline" size="sm" className="text-xs" disabled={!clearDateRange?.from || !clearDateRange?.to}>
                            {t('settings.dataManagement.clearRange')}
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>{t('settings.dataManagement.confirmTitle')}</AlertDialogTitle>
                            <AlertDialogDescription>
                              {t('settings.dataManagement.confirmRangeDescription')}
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => {
                                const startAt = clearDateRange?.from?.toISOString()
                                const endAt = clearDateRange?.to?.toISOString()
                                if (!startAt || !endAt) return
                                void clearCallStats({ startAt, endAt }).then((count) => {
                                  toast.success(t('settings.dataManagement.clearSuccess', { count }))
                                  setClearDateRange(undefined)
                                }).catch((err) => {
                                  toast.error(String(err))
                                })
                              }}
                            >
                              {t('common.confirm')}
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* ===== 关于 ===== */}
            {activeTab === 'about' && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center text-base">
                    <button
                      type="button"
                      onClick={handleAboutIconClick}
                      className="-ml-1 flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
                      aria-label={t('settings.about.title')}
                    >
                      <i className="fa-solid fa-circle-info" />
                    </button>
                    {t('settings.about.title')}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label className="text-sm">i-code</Label>
                    <span className="text-xs text-muted-foreground">{t('settings.about.description')}</span>
                  </div>
                  <Separator />
                  <div className="flex items-center justify-between">
                    <Label className="text-sm">{t('settings.about.version')}</Label>
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-muted-foreground tabular-nums">0.4.7</span>
                      {/* 关于页仅保留一个更新 icon，点击跳转到「更新」Tab */}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-6 text-primary hover:text-primary/80"
                        onClick={() => setActiveTab('update')}
                        title={t('settings.tabs.update')}
                        aria-label={t('settings.tabs.update')}
                      >
                        <i className="fa-solid fa-circle-up text-xs" />
                      </Button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <Label className="text-sm">{t('settings.about.basedOn')}</Label>
                    <span className="text-xs text-muted-foreground">Tauri 2.x + React 19</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <Label className="text-sm">{t('settings.about.license')}</Label>
                    <span className="text-xs text-muted-foreground">{t('settings.about.licenseValue')}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <Label className="text-sm">{t('settings.about.github')}</Label>
                    <a
                      href="https://github.com/xucux/i-code"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                      title={t('settings.about.githubHint')}
                    >
                      <i className="fa-brands fa-github text-sm" />
                      {t('settings.about.githubValue')}
                      <i className="fa-solid fa-arrow-up-right-from-square text-[10px]" />
                    </a>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <Label className="shrink-0 text-sm">{t('settings.about.configDir')}</Label>
                    <div className="flex min-w-0 items-center gap-1">
                      <span
                        className="truncate text-xs text-muted-foreground tabular-nums"
                        title={configDir || t('settings.about.configDirEmpty')}
                      >
                        {configDir || t('settings.about.configDirEmpty')}
                      </span>
                      {configDir && (
                        <div className="flex shrink-0 items-center gap-0.5">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 px-1.5 text-[11px]"
                            onClick={() => {
                              navigator.clipboard?.writeText(configDir)
                              toast.success(t('settings.about.configDirCopied'))
                            }}
                            title={t('settings.about.configDirCopy')}
                          >
                            <i className="fa-regular fa-copy" />
                          </Button>
                          <Separator orientation="vertical" className="mx-0.5 h-3" />
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 px-1.5 text-[11px]"
                            onClick={() => {
                              openDirectory(configDir)
                                .catch((err) => toast.error(toIcodeError(err).message))
                            }}
                            title={t('settings.about.configDirOpen')}
                          >
                            <i className="fa-regular fa-folder-open" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </ScrollPage>
      </div>
    </div>
  )
}

export const Route = createFileRoute('/settings')({
  component: SettingsPage,
})
