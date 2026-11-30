import { msg } from '@/i18n/catalog'
import {
  ArchiveRestore,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderOpen,
  Moon,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sun,
  Trash2,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { LazyCreateDesignDialog } from '@/features/create/LazyCreateDesignDialog'
import { PresetIcon } from '@/features/PresetIcon'
import { createUrl } from '@/features/presets'
import { deleteLocalDesign, listLocalDesigns, type LocalDesignSummary } from '@/lib/local'
import { importLocalProject } from '@/lib/local/projectArchive'
import { REPO_URL } from '@/lib/links'
import { quickPresets, useSizePresets } from '@/lib/sizePresets'
import { useTheme } from '@/lib/theme'
import { formatRelative } from '@/lib/time'
import {
  APP_VERSION,
  checkForDesktopUpdate,
  detectPlatform,
  downloadAndInstallUpdate,
  OFFLINE_REPO_SLUG,
  OFFLINE_REPO_URL,
  supportsInAppInstall,
  type DownloadProgress,
  type UpdateCheckResult,
} from '@/lib/updater'
import { useBlobUrl } from '@/lib/useBlobUrl'
import { usePageMeta } from '@/lib/usePageMeta'
import { Button, ConfirmDialog, Dialog, Logo, Thumbnail, useToast } from '@/ui'
import styles from './OfflineHome.module.css'

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 MB'
  const mb = bytes / (1024 * 1024)
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`
}

function DesignCard({
  design,
  onDelete,
}: {
  design: LocalDesignSummary
  onDelete(design: LocalDesignSummary): void
}) {
  const url = useBlobUrl(design.thumbnail)
  const title = design.title || 'Untitled design'
  return (
    <li className={styles.card}>
      <Link to={`/local/${design.id}`} className={styles.cardLink}>
        <div className={styles.thumbFrame}>
          <Thumbnail src={url} alt={`${title} preview`} aspect={4 / 3} fit="contain" className={styles.thumb} />
        </div>
        <div className={styles.cardMeta}>
          <span className={styles.cardTitle}>{title}</span>
          <span className={styles.cardTime}>{formatRelative(design.updatedAt)}</span>
        </div>
      </Link>
      <button
        type="button"
        className={styles.deleteBtn}
        aria-label={`Delete ${title}`}
        title={msg('Delete')}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          onDelete(design)
        }}
      >
        <Trash2 size={14} aria-hidden="true" />
      </button>
    </li>
  )
}

export default function OfflineHome() {
  usePageMeta({ title: 'Doory Offline', description: 'Offline cross-platform design editor' })

  const navigate = useNavigate()
  const { toast } = useToast()
  const catalogue = useSizePresets()
  const platform = detectPlatform()
  const isAndroid = platform === 'android'
  const canInstallInApp = supportsInAppInstall()
  const { effective: theme, toggleTheme } = useTheme()

  const [designs, setDesigns] = useState<LocalDesignSummary[]>([])
  const [loaded, setLoaded] = useState(false)
  const [query, setQuery] = useState('')
  const [pendingDelete, setPendingDelete] = useState<LocalDesignSummary | null>(null)
  const [customOpen, setCustomOpen] = useState(false)
  const [importing, setImporting] = useState(false)
  const [dropping, setDropping] = useState(false)
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [hasUpdateBadge, setHasUpdateBadge] = useState(false)
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null)
  const [downloadingUpdate, setDownloadingUpdate] = useState(false)
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null)
  const [installNotice, setInstallNotice] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)

  const refreshDesigns = useCallback(async () => {
    try {
      setDesigns(await listLocalDesigns())
    } catch {
      setDesigns([])
    } finally {
      setLoaded(true)
    }
  }, [])

  useEffect(() => {
    void refreshDesigns()
  }, [refreshDesigns])

  // Silent once-per-session update check when online (never blocks offline usage).
  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return
    const controller = new AbortController()
    void checkForDesktopUpdate(controller.signal)
      .then((res) => {
        if (res.status === 'update-available') setHasUpdateBadge(true)
      })
      .catch(() => undefined)
    return () => controller.abort()
  }, [])

  const filteredDesigns = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return designs
    return designs.filter((d) => (d.title || 'Untitled design').toLowerCase().includes(q))
  }, [designs, query])

  const handleImportFile = async (file: File) => {
    setImporting(true)
    try {
      const design = await importLocalProject(file)
      toast({
        title: msg('Project imported'),
        description: msg('Saved locally on this device.'),
        variant: 'success',
      })
      navigate(`/local/${design.id}`)
    } catch (error) {
      toast({
        title: msg('Could not import project'),
        description: error instanceof Error ? error.message : 'Choose a valid .doory project file.',
        variant: 'error',
        duration: 8000,
      })
    } finally {
      setImporting(false)
    }
  }

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true)
    setInstallNotice(null)
    setDownloadProgress(null)
    try {
      const result = await checkForDesktopUpdate()
      setUpdateResult(result)
      setHasUpdateBadge(result.status === 'update-available')
    } finally {
      setCheckingUpdate(false)
    }
  }

  const handleDownloadAndInstall = async () => {
    if (!updateResult || updateResult.status !== 'update-available' || !updateResult.asset) return
    setDownloadingUpdate(true)
    setInstallNotice(null)
    setDownloadProgress({ loaded: 0, total: updateResult.asset.size, percent: 0 })
    try {
      const { installed } = await downloadAndInstallUpdate(updateResult.asset, (progress) => {
        setDownloadProgress(progress)
      })
      if (installed) {
        setInstallNotice('Installer downloaded and opened. Follow the prompt to finish updating.')
        toast({ title: 'Installer launched', description: updateResult.asset.name, variant: 'success' })
      } else if (isAndroid) {
        setInstallNotice('APK download started in your system downloader. Tap the notification to install.')
      } else {
        setInstallNotice('Download started in your browser.')
      }
    } catch (error) {
      toast({
        title: 'Update download failed',
        description: error instanceof Error ? error.message : 'Try downloading directly from GitHub Releases.',
        variant: 'error',
      })
    } finally {
      setDownloadingUpdate(false)
    }
  }

  const presets = useMemo(() => quickPresets(catalogue, 7), [catalogue])

  return (
    <div
      className={styles.shell}
      data-dropping={dropping || undefined}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
        setDropping(true)
      }}
      onDragLeave={(e) => {
        if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return
        setDropping(false)
      }}
      onDrop={(e) => {
        setDropping(false)
        const files = [...(e.dataTransfer.files ?? [])]
        const project = files.find((f) => /\.doory$/i.test(f.name) || f.type === 'application/vnd.doory.project+zip')
        if (!project) return
        e.preventDefault()
        void handleImportFile(project)
      }}
    >
      <header className={styles.topbar}>
        <div className={styles.brandGroup}>
          <Logo height={24} />
          <span className={styles.badge}>Offline</span>
        </div>

        <div className={styles.searchWrap}>
          <Search size={15} className={styles.searchIcon} aria-hidden="true" />
          <input
            type="search"
            className={styles.searchInput}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={msg('Search your designs…')}
            aria-label={msg('Search your designs')}
          />
        </div>

        <div className={styles.actions}>
          <Button
            variant="ghost"
            size="sm"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            leftIcon={theme === 'dark' ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
            onClick={toggleTheme}
          >
            {theme === 'dark' ? 'Light' : 'Dark'}
          </Button>

          <Button
            variant="ghost"
            size="sm"
            loading={checkingUpdate}
            className={styles.updateBtn}
            leftIcon={<RefreshCw size={15} aria-hidden="true" />}
            onClick={() => void handleCheckUpdate()}
          >
            {msg('Updates')}
            {hasUpdateBadge ? <span className={styles.updateDot} aria-label="Update available" /> : null}
          </Button>

          <Button
            variant="secondary"
            size="sm"
            loading={importing}
            leftIcon={<ArchiveRestore size={15} aria-hidden="true" />}
            onClick={() => fileInputRef.current?.click()}
          >
            {msg('Import .doory')}
          </Button>

          <Button
            variant="primary"
            size="sm"
            leftIcon={<Plus size={16} aria-hidden="true" />}
            onClick={() => setCustomOpen(true)}
          >
            {msg('New design')}
          </Button>
        </div>
      </header>

      <input
        ref={fileInputRef}
        type="file"
        accept={isAndroid ? undefined : '.doory,application/vnd.doory.project+zip,application/zip'}
        hidden
        onChange={(e) => {
          const input = e.currentTarget
          const file = input.files?.[0]
          input.value = ''
          if (file) void handleImportFile(file)
        }}
      />

      <main id="main" tabIndex={-1} className={styles.main}>
        <section className={styles.section} aria-labelledby="quick-create-heading">
          <div className={styles.sectionHead}>
            <h1 id="quick-create-heading" className={styles.sectionTitle}>
              {msg('Create new')}
            </h1>
          </div>

          <ul className={styles.presetRow}>
            {presets.map((preset) => (
              <li key={preset.id} className={styles.presetItem}>
                <Link className={styles.presetCard} to={createUrl({ presetId: preset.id })}>
                  <span className={styles.presetIcon}>
                    <PresetIcon preset={preset} size={18} />
                  </span>
                  <span className={styles.presetLabel}>{preset.label}</span>
                  <span className={styles.presetDims}>
                    {preset.sourceWidth} × {preset.sourceHeight} {preset.sourceUnit}
                  </span>
                </Link>
              </li>
            ))}
            <li className={styles.presetItem}>
              <button
                type="button"
                className={`${styles.presetCard} ${styles.customCard}`}
                onClick={() => setCustomOpen(true)}
              >
                <span className={styles.presetIcon}>
                  <SlidersHorizontal size={18} aria-hidden="true" />
                </span>
                <span className={styles.presetLabel}>{msg('Custom size')}</span>
                <span className={styles.presetDims}>{msg('Any dimensions')}</span>
              </button>
            </li>
          </ul>
        </section>

        <section className={styles.section} aria-labelledby="designs-heading">
          <div className={styles.sectionHead}>
            <h2 id="designs-heading" className={styles.sectionTitle}>
              {msg('Your designs')}
              {designs.length > 0 ? <span className={styles.count}>{designs.length}</span> : null}
            </h2>
          </div>

          {!loaded ? null : designs.length === 0 ? (
            <div className={styles.empty}>
              <FolderOpen size={28} className={styles.emptyIcon} aria-hidden="true" />
              <p className={styles.emptyTitle}>{msg('No designs yet')}</p>
              <p className={styles.emptyHint}>
                {msg('Pick a canvas size above, create a custom design, or drop a .doory backup here.')}
              </p>
              <div className={styles.emptyActions}>
                <Button variant="primary" size="sm" leftIcon={<Plus size={15} />} onClick={() => setCustomOpen(true)}>
                  {msg('New design')}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<ArchiveRestore size={15} />}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {msg('Import .doory')}
                </Button>
              </div>
            </div>
          ) : filteredDesigns.length === 0 ? (
            <div className={styles.empty}>
              <p className={styles.emptyTitle}>{msg('No matching designs')}</p>
              <p className={styles.emptyHint}>{msg('Try a different search term.')}</p>
            </div>
          ) : (
            <ul className={styles.grid}>
              {filteredDesigns.map((design) => (
                <DesignCard key={design.id} design={design} onDelete={setPendingDelete} />
              ))}
            </ul>
          )}
        </section>
      </main>

      <footer className={styles.statusBar}>
        <span className={styles.credit}>
          Forked from{' '}
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
            github.com/shaongitbd/doory
          </a>
        </span>
        <span className={styles.appMeta}>
          <a href={OFFLINE_REPO_URL} target="_blank" rel="noopener noreferrer">
            {OFFLINE_REPO_SLUG}
          </a>
          <span>· v{APP_VERSION}</span>
          <span>· More projects:</span>
          <a href="https://bytegif.com" target="_blank" rel="noopener noreferrer">
            bytegif.com
          </a>
        </span>
      </footer>

      {dropping ? <div className={styles.dropOverlay}>Drop .doory project file to import</div> : null}

      <LazyCreateDesignDialog open={customOpen} onClose={() => setCustomOpen(false)} initialTab="custom" />

      <ConfirmDialog
        open={pendingDelete !== null}
        title={`Delete “${pendingDelete?.title || 'Untitled design'}”?`}
        description={msg('This design is stored locally on this device and cannot be recovered once deleted.')}
        confirmLabel="Delete design"
        tone="danger"
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return
          try {
            await deleteLocalDesign(pendingDelete.id)
            toast({ title: msg('Design deleted'), variant: 'success' })
          } catch {
            toast({ title: msg('Could not delete design'), description: msg('Please try again.'), variant: 'error' })
          }
          setPendingDelete(null)
          await refreshDesigns()
        }}
      />

      <Dialog
        open={updateResult !== null}
        onClose={() => {
          if (!downloadingUpdate) setUpdateResult(null)
        }}
        title={
          updateResult?.status === 'update-available'
            ? `Update available (v${updateResult.latestVersion})`
            : updateResult?.status === 'up-to-date'
              ? 'You’re up to date'
              : updateResult?.status === 'no-releases'
                ? 'No releases published yet'
                : 'Update check failed'
        }
        size="sm"
      >
        {updateResult?.status === 'update-available' ? (
          <div className={styles.updateBody}>
            <p className={styles.updateSummary}>
              <strong>{updateResult.releaseName}</strong> is available on GitHub (you have v
              {updateResult.currentVersion}).
              {updateResult.asset ? ` Package: ${updateResult.asset.name} (${formatBytes(updateResult.asset.size)}).` : ''}
            </p>
            {updateResult.notes ? <pre className={styles.updateNotes}>{updateResult.notes}</pre> : null}
            {downloadProgress ? (
              <div className={styles.progressWrap}>
                <div className={styles.progressTrack}>
                  <div
                    className={styles.progressFill}
                    style={{ width: `${downloadProgress.percent ?? 100}%` }}
                  />
                </div>
                <span className={styles.progressLabel}>
                  {downloadProgress.percent !== null
                    ? `${downloadProgress.percent}% · ${formatBytes(downloadProgress.loaded)} / ${formatBytes(downloadProgress.total)}`
                    : `Downloaded ${formatBytes(downloadProgress.loaded)}`}
                </span>
              </div>
            ) : null}
            {installNotice ? <p className={styles.updateOk}>{installNotice}</p> : null}
            <div className={styles.updateActions}>
              {updateResult.asset ? (
                <Button
                  variant="primary"
                  size="sm"
                  loading={downloadingUpdate}
                  leftIcon={<Download size={15} aria-hidden="true" />}
                  onClick={() => void handleDownloadAndInstall()}
                >
                  {canInstallInApp
                    ? 'Download & Install'
                    : isAndroid
                      ? 'Download APK'
                      : 'Download Update'}
                </Button>
              ) : null}
              <a
                href={updateResult.releaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={updateResult.asset ? styles.secondaryLink : styles.downloadLink}
              >
                GitHub Release
                <ExternalLink size={13} aria-hidden="true" />
              </a>
              <Button variant="ghost" size="sm" disabled={downloadingUpdate} onClick={() => setUpdateResult(null)}>
                Close
              </Button>
            </div>
          </div>
        ) : updateResult?.status === 'up-to-date' ? (
          <div className={styles.updateBody}>
            <p className={styles.updateOk}>
              <CheckCircle2 size={18} aria-hidden="true" />
              <span>Doory Offline v{updateResult.currentVersion} is the latest version.</span>
            </p>
            <div className={styles.updateActions}>
              <a
                href={updateResult.releaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.secondaryLink}
              >
                Release Notes
                <ExternalLink size={13} aria-hidden="true" />
              </a>
              <Button variant="secondary" size="sm" onClick={() => setUpdateResult(null)}>
                Close
              </Button>
            </div>
          </div>
        ) : updateResult?.status === 'no-releases' ? (
          <div className={styles.updateBody}>
            <p className={styles.updateSummary}>
              No GitHub releases were found yet for <code>{OFFLINE_REPO_SLUG}</code>. You are running v
              {updateResult.currentVersion}.
            </p>
            <div className={styles.updateActions}>
              <a
                href={updateResult.releasesUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.secondaryLink}
              >
                Open GitHub Releases
                <ExternalLink size={13} aria-hidden="true" />
              </a>
              <Button variant="secondary" size="sm" onClick={() => setUpdateResult(null)}>
                Close
              </Button>
            </div>
          </div>
        ) : updateResult?.status === 'error' ? (
          <div className={styles.updateBody}>
            <p className={styles.updateSummary}>{updateResult.message}</p>
            <div className={styles.updateActions}>
              <Button variant="secondary" size="sm" onClick={() => void handleCheckUpdate()}>
                Try again
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setUpdateResult(null)}>
                Close
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  )
}
