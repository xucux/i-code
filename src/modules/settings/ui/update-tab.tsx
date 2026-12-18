/**
 * 设置页「更新」Tab
 *
 * 整合三类与更新相关的能力：
 * 1. 更新源配置（GitHub 源 / 镜像源，GitHub 源支持独立加速代理）；
 * 2. 手动检查更新（复用 `UpdateCheckDialog` 展示结果与下载进度）；
 * 3. 更新历史（读取本地嵌入的 version_history.json，分页展示版本列表，点击查看版本详情）。
 *
 * 更新请求链路独立于全局代理：
 * - 镜像源强制直连，不受任何代理影响；
 * - GitHub 源可使用独立更新代理，未配置时直连。
 */
import { useCallback, useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { getVersion } from '@tauri-apps/api/app'
import { toast } from 'sonner'
import { useTranslation } from '@/modules/i18n/use-translation'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { toIcodeError } from '@/core/errors'
import { getSettings, updateSettings } from '@/hooks/use-settings'
import {
  DEFAULT_UPDATE_MIRROR_URL,
  UPDATE_MIRROR_PRESETS,
} from '@/modules/settings/types'
import type { UpdateSource } from '@/modules/settings/types'
import { MarkdownContent } from '@/components/ui/markdown-content'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { UpdateCheckDialog, type CheckUpdateResult } from '@/modules/settings/ui/update-check'
import type { VersionHistoryEntry } from '@/modules/settings/types'
import {
  pickHistoryContent,
  pickHistoryTitle,
  resolveHistoryLanguage,
  useVersionHistory,
} from '@/hooks/use-version-history'

const HISTORY_PAGE_URL = 'https://github.com/xucux/i-code/blob/main/version_history.json'
/** 更新历史列表每页展示的版本数量 */
const HISTORY_PAGE_SIZE = 5

export function UpdateTab() {
  const { t, i18n } = useTranslation()
  const historyLanguage = resolveHistoryLanguage(i18n.language ?? 'zh-CN')

  // ===== 更新源配置 =====
  const [source, setSource] = useState<UpdateSource>('mirror')
  const [mirrorUrl, setMirrorUrl] = useState(DEFAULT_UPDATE_MIRROR_URL)
  const [customMirrorUrl, setCustomMirrorUrl] = useState('')
  const [proxyUrl, setProxyUrl] = useState('')
  const [savedProxyUrl, setSavedProxyUrl] = useState('')

  useEffect(() => {
    let cancelled = false
    getSettings()
      .then((s) => {
        if (cancelled) return
        setSource(s.updateSource ?? (s.updateMirrorEnabled === false ? 'github' : 'mirror'))
        const mirror = s.updateMirrorUrl || DEFAULT_UPDATE_MIRROR_URL
        setMirrorUrl(mirror)
        setCustomMirrorUrl(mirror)
        setProxyUrl(s.updateProxyUrl ?? '')
        setSavedProxyUrl(s.updateProxyUrl ?? '')
      })
      .catch(() => {
        // web 预览模式下 Tauri 命令不可用：保持默认值
      })
    return () => {
      cancelled = true
    }
  }, [])

  // 切换更新源（立即持久化）
  const handleChangeSource = async (next: UpdateSource) => {
    setSource(next)
    try {
      await updateSettings({ updateSource: next })
    } catch (err) {
      toast.error(toIcodeError(err).message)
    }
  }

  // 保存镜像源地址
  const handleSaveMirror = async (url: string) => {
    const normalized = url.trim() || DEFAULT_UPDATE_MIRROR_URL
    try {
      await updateSettings({ updateSource: 'mirror', updateMirrorUrl: normalized })
      setSource('mirror')
      setMirrorUrl(normalized)
      setCustomMirrorUrl(normalized)
      toast.success(t('settings.updateMirror.saveSuccess'))
    } catch (err) {
      toast.error(toIcodeError(err).message)
    }
  }

  // 选择镜像源预设（非 custom 时立即保存）
  const handleSelectMirrorPreset = async (value: string) => {
    if (value === 'custom') return
    await handleSaveMirror(value)
  }

  // 保存 GitHub 源独立加速代理
  const handleSaveProxy = async () => {
    const normalized = proxyUrl.trim()
    try {
      await updateSettings({ updateSource: 'github', updateProxyUrl: normalized })
      setSource('github')
      setProxyUrl(normalized)
      setSavedProxyUrl(normalized)
      toast.success(t('settings.updateMirror.saveSuccess'))
    } catch (err) {
      toast.error(toIcodeError(err).message)
    }
  }

  const mirrorPresetValue =
    UPDATE_MIRROR_PRESETS.find((p) => p.value === mirrorUrl)?.value ?? 'custom'

  // ===== 检查更新 =====
  const [currentVersion, setCurrentVersion] = useState('')
  const [checking, setChecking] = useState(false)
  const [result, setResult] = useState<CheckUpdateResult | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  useEffect(() => {
    getVersion()
      .then(setCurrentVersion)
      .catch(() => setCurrentVersion('0.4.4'))
  }, [])

  const handleCheckUpdate = useCallback(async () => {
    setChecking(true)
    try {
      const res = await invoke<CheckUpdateResult>('check_update')
      setResult(res)
      setDialogOpen(true)
    } catch (err) {
      toast.error(t('settings.about.checkUpdateFailed'), {
        description: toIcodeError(err).message,
      })
    } finally {
      setChecking(false)
    }
  }, [t])

  // ===== 更新历史 =====
  const { state: history } = useVersionHistory()
  const [historyPage, setHistoryPage] = useState(1)
  const [selectedEntry, setSelectedEntry] = useState<VersionHistoryEntry | null>(null)

  const allVersions = history.status === 'done' ? history.data.versions : []
  const totalPages = Math.max(1, Math.ceil(allVersions.length / HISTORY_PAGE_SIZE))
  const currentPage = Math.min(historyPage, totalPages)
  const pageEntries = allVersions.slice(
    (currentPage - 1) * HISTORY_PAGE_SIZE,
    currentPage * HISTORY_PAGE_SIZE
  )

  const openOnGithub = () => {
    void invoke('open_url', { url: HISTORY_PAGE_URL })
  }

  return (
    <>
      {/* 更新源配置 */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            <i className={cn('fa-solid fa-cloud-arrow-down mr-2 text-muted-foreground')} />
            {t('settings.updateMirror.title')}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label className="text-sm">{t('settings.updateMirror.sourceLabel')}</Label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleChangeSource('github')}
                className={cn(
                  'flex flex-col gap-1 rounded-md border p-2.5 text-left text-xs transition-colors',
                  source === 'github'
                    ? 'border-primary bg-primary/5 text-primary'
                    : 'hover:bg-muted/50'
                )}
              >
                <span className="flex items-center gap-1.5 font-medium">
                  <i className="fa-brands fa-github text-sm" />
                  {t('settings.updateMirror.sourceGithub')}
                </span>
                <span className="text-muted-foreground text-[11px]">
                  {t('settings.updateMirror.sourceGithubDesc')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => void handleChangeSource('mirror')}
                className={cn(
                  'flex flex-col gap-1 rounded-md border p-2.5 text-left text-xs transition-colors',
                  source === 'mirror'
                    ? 'border-primary bg-primary/5 text-primary'
                    : 'hover:bg-muted/50'
                )}
              >
                <span className="flex items-center gap-1.5 font-medium">
                  <i className="fa-solid fa-bolt text-sm" />
                  {t('settings.updateMirror.sourceMirror')}
                </span>
                <span className="text-muted-foreground text-[11px]">
                  {t('settings.updateMirror.sourceMirrorDesc')}
                </span>
              </button>
            </div>
          </div>

          <Separator />

          {source === 'mirror' ? (
            <div className="space-y-2">
              <Label className="text-sm">{t('settings.updateMirror.source')}</Label>
              <Select
                value={mirrorPresetValue}
                onValueChange={(v) => void handleSelectMirrorPreset(v)}
              >
                <SelectTrigger className="h-8 w-full text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {UPDATE_MIRROR_PRESETS.map((preset) => (
                    <SelectItem key={preset.value} value={preset.value}>
                      {preset.label}
                    </SelectItem>
                  ))}
                  <SelectItem value="custom">{t('settings.updateMirror.custom')}</SelectItem>
                </SelectContent>
              </Select>
              {mirrorPresetValue === 'custom' && (
                <div className="flex items-center gap-2">
                  <Input
                    className="h-8 flex-1 font-mono text-xs"
                    placeholder="https://your-mirror.example.com/"
                    value={customMirrorUrl}
                    onChange={(e) => setCustomMirrorUrl(e.target.value)}
                  />
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 shrink-0 text-xs"
                    disabled={!customMirrorUrl.trim() || customMirrorUrl.trim() === mirrorUrl}
                    onClick={() => void handleSaveMirror(customMirrorUrl)}
                  >
                    <i className="fa-solid fa-floppy-disk mr-1.5 text-xs" />
                    {t('common.save')}
                  </Button>
                </div>
              )}
              <p className="text-muted-foreground text-[11px] break-all">
                {t('settings.updateMirror.currentUrl')}：{mirrorUrl}
              </p>
              <p className="text-muted-foreground text-[11px]">
                {t('settings.updateMirror.mirrorNoProxyHint')}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <Label className="text-sm">{t('settings.updateMirror.githubProxy')}</Label>
              <div className="flex items-center gap-2">
                <Input
                  className="h-8 flex-1 font-mono text-xs"
                  placeholder={t('settings.updateMirror.githubProxyPlaceholder')}
                  value={proxyUrl}
                  onChange={(e) => setProxyUrl(e.target.value)}
                />
                <Button
                  type="button"
                  size="sm"
                  className="h-8 shrink-0 text-xs"
                  disabled={proxyUrl.trim() === savedProxyUrl}
                  onClick={() => void handleSaveProxy()}
                >
                  <i className="fa-solid fa-floppy-disk mr-1.5 text-xs" />
                  {t('common.save')}
                </Button>
              </div>
              <p className="text-muted-foreground text-[11px]">
                {t('settings.updateMirror.githubProxyDesc')}
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 检查更新 */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            <i className={cn('fa-solid fa-arrows-rotate mr-2 text-muted-foreground')} />
            {t('settings.about.checkUpdate')}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between gap-3 rounded-md border p-2.5">
            <div className="space-y-0.5">
              <Label className="text-sm">{t('settings.about.currentVersion')}</Label>
              <p className="text-muted-foreground text-xs tabular-nums">
                {currentVersion || '—'}
              </p>
            </div>
            <Button
              size="sm"
              className="h-8 shrink-0 text-xs"
              onClick={() => void handleCheckUpdate()}
              disabled={checking}
            >
              <i
                className={cn(
                  'mr-1.5 text-xs',
                  checking ? 'fa-solid fa-spinner fa-spin' : 'fa-solid fa-circle-up'
                )}
              />
              {checking ? t('common.loading') : t('settings.about.checkUpdate')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 更新历史 */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-base">
              <i className={cn('fa-solid fa-clock-rotate-left mr-2 text-muted-foreground')} />
              {t('settings.about.changelogTitle')}
            </CardTitle>
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                onClick={openOnGithub}
              >
                <i className="fa-brands fa-github mr-1.5 text-xs" />
                {t('settings.about.changelogOpenGithub')}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {(history.status === 'idle' || history.status === 'loading') && (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
              <i className="fa-solid fa-spinner fa-spin text-[10px]" />
              {t('settings.about.changelogLoading')}
            </div>
          )}
          {history.status === 'error' && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300">
              <i className="fa-solid fa-circle-exclamation mt-0.5 shrink-0 text-[10px]" />
              <span>{history.message}</span>
            </div>
          )}
          {history.status === 'done' && allVersions.length === 0 && (
            <div className="py-8 text-center text-xs text-muted-foreground">
              {t('settings.about.changelogEmpty')}
            </div>
          )}
          {history.status === 'done' && allVersions.length > 0 && (
            <div className="space-y-2">
              {pageEntries.map((entry) => {
                const title = pickHistoryTitle(entry, historyLanguage)
                return (
                  <button
                    key={entry.version}
                    type="button"
                    onClick={() => setSelectedEntry(entry)}
                    className="flex w-full items-center justify-between gap-3 rounded-md border px-3 py-2 text-left transition-colors hover:bg-muted/50"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-semibold tabular-nums">
                          v{entry.version}
                        </span>
                        <span className="text-muted-foreground text-[11px] tabular-nums">
                          {entry.date}
                        </span>
                      </div>
                      {title && (
                        <p className="text-muted-foreground truncate text-xs">{title}</p>
                      )}
                    </div>
                    <i className="fa-solid fa-chevron-right shrink-0 text-[10px] text-muted-foreground" />
                  </button>
                )
              })}
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-muted-foreground text-[11px] tabular-nums">
                  {t('settings.about.changelogPageInfo', {
                    current: currentPage,
                    total: totalPages,
                  })}
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    disabled={currentPage <= 1}
                    onClick={() => setHistoryPage(Math.max(1, currentPage - 1))}
                  >
                    <i className="fa-solid fa-chevron-left mr-1 text-[10px]" />
                    {t('settings.about.changelogPrev')}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    disabled={currentPage >= totalPages}
                    onClick={() => setHistoryPage(Math.min(totalPages, currentPage + 1))}
                  >
                    {t('settings.about.changelogNext')}
                    <i className="fa-solid fa-chevron-right ml-1 text-[10px]" />
                  </Button>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 更新结果与下载弹窗 */}
      <UpdateCheckDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        result={result}
        currentVersion={currentVersion}
      />

      {/* 版本详情弹窗 */}
      <Dialog
        open={selectedEntry !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedEntry(null)
        }}
      >
        <DialogContent className="max-w-2xl gap-3 p-4">
          <DialogHeader className="space-y-1">
            <DialogTitle className="flex items-center gap-2 text-base">
              <i className="fa-solid fa-code-branch text-primary" />
              <span className="font-mono tabular-nums">v{selectedEntry?.version}</span>
            </DialogTitle>
            <DialogDescription className="flex flex-wrap items-center gap-2 text-xs">
              <span className="tabular-nums">{selectedEntry?.date}</span>
              {selectedEntry && pickHistoryTitle(selectedEntry, historyLanguage) && (
                <span>· {pickHistoryTitle(selectedEntry, historyLanguage)}</span>
              )}
            </DialogDescription>
          </DialogHeader>
          {selectedEntry && (
            <div className="max-h-[55vh] overflow-y-auto rounded-md border p-3 custom-scrollbar">
              <MarkdownContent content={pickHistoryContent(selectedEntry, historyLanguage)} />
            </div>
          )}
          <DialogFooter>
            <Button size="sm" onClick={() => setSelectedEntry(null)}>
              {t('common.close')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
