import React, { useEffect, useRef, useState } from 'react'
import { ImagePlus, Loader2 } from 'lucide-react'
import { buildTimelineSchedule } from '@shared/engine'
import { performUndo, runImportPaths } from '@renderer/services/photoWorkflow'
import { runOpenProject, runSaveProject } from '@renderer/services/projectWorkflow'
import { useProjectStore } from '@renderer/store/useProjectStore'
import { useUiStore } from '@renderer/store/useUiStore'
import { CanvasOverlayEditor } from '../canvas/CanvasOverlayEditor'
import { SafeFrameViewport } from '../canvas/SafeFrameViewport'
import { ExportModal } from '../modals/ExportModal'
import { RelinkPhotosModal } from '../modals/RelinkPhotosModal'
import { SettingsModal } from '../modals/SettingsModal'
import { TimelineSidebar } from '../sidebar/TimelineSidebar'
import { PlaybackBar } from './PlaybackBar'
import { TopToolbar } from './TopToolbar'

const TEXT_INPUT_TYPES = new Set(['text', 'search', 'url', 'email', 'password', 'number'])

function isEditableTextElement(el: Element | null): boolean {
  if (!el) return false
  if (el instanceof HTMLTextAreaElement) return true
  if (el instanceof HTMLElement && el.isContentEditable) return true
  if (el instanceof HTMLInputElement) {
    return TEXT_INPUT_TYPES.has((el.type || 'text').toLowerCase())
  }
  return false
}

export const MainLayout: React.FC = () => {
  const toastMessage = useUiStore((s) => s.toastMessage)
  const importProgress = useUiStore((s) => s.importProgress)

  const [isDraggingFiles, setIsDraggingFiles] = useState(false)
  const dragDepthRef = useRef(0)

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void runSaveProject({ saveAs: e.shiftKey })
        return
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        void runOpenProject()
        return
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
        if (isEditableTextElement(document.activeElement)) {
          return
        }
        e.preventDefault()
        performUndo()
        return
      }

      if (e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const active = document.activeElement
        if (
          isEditableTextElement(active) ||
          active instanceof HTMLButtonElement ||
          active instanceof HTMLSelectElement ||
          active instanceof HTMLAnchorElement
        ) {
          return
        }
        const project = useProjectStore.getState().project
        if (project.nodes.length === 0) return
        e.preventDefault()
        const ui = useUiStore.getState()
        const total = buildTimelineSchedule(project).totalDurationSec
        if (ui.isPlaying) {
          ui.setIsPlaying(false)
        } else {
          if (ui.currentTimeSec >= total - 0.01) {
            ui.setCurrentTimeSec(0)
          }
          ui.setIsPlaying(true)
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const hasFilePayload = (e: React.DragEvent): boolean => {
    return Array.from(e.dataTransfer.types).includes('Files')
  }

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>): void => {
    if (!hasFilePayload(e)) return
    e.preventDefault()
    dragDepthRef.current += 1
    setIsDraggingFiles(true)
  }

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>): void => {
    if (!hasFilePayload(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>): void => {
    if (!hasFilePayload(e)) return
    e.preventDefault()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) {
      setIsDraggingFiles(false)
    }
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>): void => {
    e.preventDefault()
    dragDepthRef.current = 0
    setIsDraggingFiles(false)

    const files = Array.from(e.dataTransfer.files)
    if (files.length === 0) return

    const paths = files
      .map((file) => window.tourRecapAPI.photos.getPathForFile(file))
      .filter((p) => p && p.trim().length > 0)

    if (paths.length === 1 && paths[0].toLowerCase().endsWith('.tourrecap')) {
      void runOpenProject(paths[0])
      return
    }

    if (paths.length > 0) {
      void runImportPaths(paths)
    }
  }

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative h-screen w-screen flex flex-col bg-[#0B0F19] text-slate-100 overflow-hidden"
    >
      <TopToolbar />

      <div className="flex-1 min-h-0 flex">
        <CanvasOverlayEditor />

        <main className="flex-1 min-w-0 min-h-0 flex flex-col">
          <SafeFrameViewport />
          <PlaybackBar />
        </main>

        <TimelineSidebar />
      </div>

      <SettingsModal />
      <RelinkPhotosModal />
      <ExportModal />

      {isDraggingFiles && (
        <div className="pointer-events-none fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-6">
          <div className="rounded-2xl border-2 border-dashed border-cyan-400/80 bg-slate-900/90 px-10 py-8 text-center shadow-2xl">
            <ImagePlus className="w-10 h-10 text-cyan-400 mx-auto mb-3" />
            <div className="text-base font-semibold text-slate-100">放開滑鼠以匯入旅遊相片或資料夾</div>
            <p className="text-xs text-slate-400 mt-1.5">
              支援 JPG、PNG、WebP 與 iPhone HEIC（自動讀取 EXIF 時間與 GPS 並建立縮圖快取）
            </p>
          </div>
        </div>
      )}

      {importProgress && (
        <div className="pointer-events-none fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-slate-900/95 border border-cyan-500/40 text-xs text-slate-100 shadow-2xl backdrop-blur-sm flex items-center gap-3 min-w-[280px]">
          <Loader2 className="w-4 h-4 animate-spin text-cyan-400 shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium text-cyan-200">
                {importProgress.total > 0
                  ? `匯入相片 (${importProgress.processed}/${importProgress.total})`
                  : '掃描檔案中…'}
              </span>
              {importProgress.total > 0 && (
                <span className="font-mono text-[11px] text-slate-400">
                  {Math.round((importProgress.processed / importProgress.total) * 100)}%
                </span>
              )}
            </div>
            {importProgress.currentFile && (
              <div className="text-[11px] text-slate-400 truncate mt-0.5">
                {importProgress.currentFile}
              </div>
            )}
          </div>
        </div>
      )}

      {toastMessage && !importProgress && (
        <div className="pointer-events-none fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-slate-900/95 border border-slate-700 text-xs text-slate-100 shadow-xl backdrop-blur-sm">
          {toastMessage}
        </div>
      )}
    </div>
  )
}
