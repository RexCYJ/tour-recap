import React, { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  BookOpen,
  Camera,
  ChevronDown,
  Compass,
  Cpu,
  Film,
  FilePlus2,
  FolderInput,
  FolderOpen,
  Globe,
  ImagePlus,
  Images,
  Layers,
  Map as MapIcon,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  RectangleHorizontal,
  RectangleVertical,
  Save,
  Settings,
  Sparkles,
  Square,
  Undo2
} from 'lucide-react'
import { getAspectKey } from '@shared/constants/resolutions'
import type { AspectRatio, ThemeId } from '@shared/types/project'
import { performUndo, runImportPaths } from '@renderer/services/photoWorkflow'
import {
  runNewProject,
  runOpenProject,
  runSaveProject
} from '@renderer/services/projectWorkflow'
import { useProjectStore } from '@renderer/store/useProjectStore'
import { useUiStore } from '@renderer/store/useUiStore'

const THEME_OPTIONS: Array<{
  id: ThemeId
  label: string
  iconClass: string
  Icon: React.FC<{ className?: string }>
}> = [
  { id: 'original', label: '原版風格', iconClass: 'text-sky-300', Icon: Layers },
  { id: 'tech', label: '科技風格', iconClass: 'text-cyan-400', Icon: Cpu },
  { id: 'diary', label: '日記風格', iconClass: 'text-orange-400', Icon: BookOpen },
  { id: 'retro', label: '復古風格', iconClass: 'text-amber-500', Icon: Camera },
  { id: 'rococo', label: '洛可可風格', iconClass: 'text-rose-300', Icon: Sparkles }
]

const ASPECT_OPTIONS: AspectRatio[] = ['16:9', '4:3', '1:1']

export const TopToolbar: React.FC = () => {
  const project = useProjectStore((s) => s.project)
  const currentFilePath = useProjectStore((s) => s.currentFilePath)
  const isDirty = useProjectStore((s) => s.isDirty)
  const pastCount = useProjectStore((s) => s.past.length)
  const maxHistorySteps = useProjectStore((s) => s.maxHistorySteps)
  const setProjection = useProjectStore((s) => s.setProjection)
  const setAspectRatio = useProjectStore((s) => s.setAspectRatio)
  const setOrientation = useProjectStore((s) => s.setOrientation)
  const setTheme = useProjectStore((s) => s.setTheme)
  const setProjectName = useProjectStore((s) => s.setProjectName)

  const sidebarCollapsed = useUiStore((s) => s.sidebarCollapsed)
  const toggleSidebar = useUiStore((s) => s.toggleSidebar)
  const setSettingsOpen = useUiStore((s) => s.setSettingsOpen)
  const setRelinkModalOpen = useUiStore((s) => s.setRelinkModalOpen)
  const setExportModalOpen = useUiStore((s) => s.setExportModalOpen)
  const setIsPlaying = useUiStore((s) => s.setIsPlaying)

  const missingCount = Object.values(project.photos).filter((p) => p.missing).length

  const [importMenuOpen, setImportMenuOpen] = useState(false)
  const importMenuRef = useRef<HTMLDivElement | null>(null)
  const [isEditingName, setIsEditingName] = useState(false)
  const [nameDraft, setNameDraft] = useState(project.name)
  const nameInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!isEditingName) {
      setNameDraft(project.name)
    }
  }, [project.name, isEditingName])

  useEffect(() => {
    if (isEditingName) {
      nameInputRef.current?.focus()
      nameInputRef.current?.select()
    }
  }, [isEditingName])

  const commitProjectName = (): void => {
    const trimmed = nameDraft.trim()
    const nextName = trimmed || '未命名旅遊專案'
    if (nextName !== project.name) {
      setProjectName(nextName)
    }
    setNameDraft(nextName)
    setIsEditingName(false)
  }

  useEffect(() => {
    if (!importMenuOpen) return
    const handlePointerDown = (e: MouseEvent): void => {
      if (importMenuRef.current && !importMenuRef.current.contains(e.target as Node)) {
        setImportMenuOpen(false)
      }
    }
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setImportMenuOpen(false)
      }
    }
    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [importMenuOpen])

  const handlePickFiles = async (): Promise<void> => {
    setImportMenuOpen(false)
    const paths = await window.tourRecapAPI.photos.pickFiles()
    if (paths.length > 0) {
      await runImportPaths(paths)
    }
  }

  const handlePickFolder = async (): Promise<void> => {
    setImportMenuOpen(false)
    const paths = await window.tourRecapAPI.photos.pickFolder()
    if (paths.length > 0) {
      await runImportPaths(paths)
    }
  }

  const { aspectRatio, orientation, projection, theme } = project.canvas
  const activeAspectKey = getAspectKey(aspectRatio, orientation)
  const isSquare = aspectRatio === '1:1'

  return (
    <header className="h-14 shrink-0 border-b border-slate-800/90 bg-slate-950/95 px-3 flex items-center justify-between gap-2 select-none z-20">
      {/* Left: Brand & Project Actions */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex items-center gap-2 pr-2 border-r border-slate-800">
          <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center shadow-sm shadow-cyan-500/20">
            <Compass className="w-4 h-4 text-white" />
          </div>
          <div className="leading-tight block min-w-0">
            <div className="text-sm font-semibold tracking-wide text-slate-100">Tour Recap</div>
            {isEditingName ? (
              <input
                ref={nameInputRef}
                type="text"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={commitProjectName}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    commitProjectName()
                  } else if (e.key === 'Escape') {
                    e.preventDefault()
                    setNameDraft(project.name)
                    setIsEditingName(false)
                  }
                }}
                aria-label="編輯專案名稱"
                placeholder="未命名旅遊專案"
                className="w-[148px] px-1.5 py-0.5 rounded border border-cyan-500/70 bg-slate-900 text-[11px] text-slate-100 focus:outline-none select-text"
              />
            ) : (
              <button
                type="button"
                onClick={() => {
                  setNameDraft(project.name)
                  setIsEditingName(true)
                }}
                title="點擊編輯專案名稱"
                aria-label="點擊編輯專案名稱"
                className="group flex items-center gap-1 max-w-[148px] px-1 -ml-1 rounded hover:bg-slate-800/80 text-[11px] text-slate-400 hover:text-slate-100 transition-colors cursor-text"
              >
                <span className="truncate">{project.name}</span>
                <Pencil className="w-2.5 h-2.5 shrink-0 opacity-0 group-hover:opacity-80 transition-opacity" />
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => runNewProject()}
          className="p-2 rounded-md text-slate-200 hover:bg-slate-800/80 transition-colors cursor-pointer"
          title="新增專案"
          aria-label="新增專案"
        >
          <FilePlus2 className="w-4 h-4 text-slate-300" />
        </button>

        <button
          type="button"
          onClick={() => void runOpenProject()}
          className="p-2 rounded-md text-slate-200 hover:bg-slate-800/80 transition-colors cursor-pointer"
          title="開啟專案 (.tourrecap · Ctrl+O)"
          aria-label="開啟專案"
        >
          <FolderOpen className="w-4 h-4 text-slate-300" />
        </button>

        <button
          type="button"
          onClick={(e) => void runSaveProject({ saveAs: e.shiftKey })}
          className="relative p-2 rounded-md text-slate-200 hover:bg-slate-800/80 transition-colors cursor-pointer"
          title={
            currentFilePath
              ? `儲存專案 (Ctrl+S · 按住 Shift 另存新檔)\n${currentFilePath}`
              : '儲存專案 (.tourrecap · Ctrl+S)'
          }
          aria-label="儲存專案"
        >
          <Save className="w-4 h-4 text-slate-300" />
          {isDirty && (
            <span
              className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-amber-400"
              aria-hidden="true"
            />
          )}
        </button>

        {missingCount > 0 && (
          <button
            type="button"
            onClick={() => setRelinkModalOpen(true)}
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-300 text-[11px] font-medium transition-colors cursor-pointer"
            title={`偵測到 ${missingCount} 張遺失原圖，點擊開啟修復工具`}
            aria-label="修復遺失原圖"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>{missingCount}</span>
          </button>
        )}

        <button
          type="button"
          disabled={pastCount === 0}
          onClick={() => performUndo()}
          className="relative flex items-center gap-1 p-2 rounded-md text-slate-200 hover:bg-slate-800/80 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          title={`返回上一步 (Ctrl+Z · ${pastCount}/${maxHistorySteps})`}
          aria-label="返回上一步"
        >
          <Undo2 className="w-4 h-4 text-slate-300" />
          {pastCount > 0 && (
            <span className="px-1 rounded bg-slate-800 text-[10px] font-mono text-cyan-300 leading-tight">
              {pastCount}
            </span>
          )}
        </button>

        <div ref={importMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setImportMenuOpen((o) => !o)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 transition-colors cursor-pointer"
            title="匯入相片或資料夾（亦支援直接拖放至視窗）"
            aria-label="匯入相片或資料夾"
          >
            <ImagePlus className="w-4 h-4" />
            <ChevronDown className="w-3 h-3 opacity-80" />
          </button>

          {importMenuOpen && (
            <div className="absolute left-0 mt-1.5 w-48 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl py-1 z-40">
              <button
                type="button"
                onClick={() => void handlePickFiles()}
                className="w-full px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
              >
                <Images className="w-3.5 h-3.5 text-cyan-400" />
                <span>選擇相片檔案…</span>
              </button>
              <button
                type="button"
                onClick={() => void handlePickFolder()}
                className="w-full px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
              >
                <FolderInput className="w-3.5 h-3.5 text-cyan-400" />
                <span>選擇相片資料夾…</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Center: Projection, Aspect Ratio & Orientation, Theme */}
      <div className="flex items-center gap-2 overflow-x-auto">
        {/* 3D / 2D Projection Toggle */}
        <div
          className="flex items-center bg-slate-900 border border-slate-800 rounded-lg p-0.5"
          role="group"
          aria-label="地圖投影模式"
        >
          <button
            type="button"
            onClick={() => setProjection('globe')}
            title="3D 地球投影"
            aria-label="3D 地球投影"
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              projection === 'globe'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Globe className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setProjection('mercator')}
            title="2D 平面地圖投影"
            aria-label="2D 平面地圖投影"
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              projection === 'mercator'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <MapIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Aspect Ratio & Orientation */}
        <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-lg p-0.5">
          {ASPECT_OPTIONS.map((ratio) => (
            <button
              key={ratio}
              type="button"
              onClick={() => setAspectRatio(ratio)}
              title={`比例 ${ratio}`}
              className={`px-2 py-1 rounded-md text-xs font-mono transition-colors cursor-pointer ${
                aspectRatio === ratio
                  ? 'bg-slate-700 text-white font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {ratio}
            </button>
          ))}

          <div className="w-px h-4 bg-slate-800 mx-0.5" />

          <button
            type="button"
            disabled={isSquare}
            onClick={() => setOrientation('landscape')}
            title={isSquare ? '1:1 比例固定為正方形' : '橫式 (Landscape)'}
            aria-label="橫式"
            className={`p-1.5 rounded-md transition-colors ${
              isSquare
                ? 'text-slate-600 cursor-not-allowed'
                : orientation === 'landscape'
                  ? 'bg-slate-700 text-white cursor-pointer'
                  : 'text-slate-400 hover:text-slate-200 cursor-pointer'
            }`}
          >
            <RectangleHorizontal className="w-4 h-4" />
          </button>

          <button
            type="button"
            disabled={isSquare}
            onClick={() => setOrientation('portrait')}
            title={isSquare ? '1:1 比例固定為正方形' : '直式 (Portrait)'}
            aria-label="直式"
            className={`p-1.5 rounded-md transition-colors ${
              isSquare
                ? 'text-slate-600 cursor-not-allowed'
                : orientation === 'portrait'
                  ? 'bg-slate-700 text-white cursor-pointer'
                  : 'text-slate-400 hover:text-slate-200 cursor-pointer'
            }`}
          >
            {isSquare ? (
              <Square className="w-4 h-4" />
            ) : (
              <RectangleVertical className="w-4 h-4" />
            )}
          </button>

          <span className="px-2 py-0.5 ml-0.5 rounded bg-slate-950 text-[11px] font-mono text-cyan-300 border border-slate-800">
            {activeAspectKey}
          </span>
        </div>

        {/* 4 Themes Quick Switcher */}
        <div
          className="flex items-center bg-slate-900 border border-slate-800 rounded-lg p-0.5"
          role="group"
          aria-label="視覺風格"
        >
          {THEME_OPTIONS.map(({ id, label, iconClass, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTheme(id)}
              title={label}
              aria-label={label}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                theme === id
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className={`w-4 h-4 ${theme === id ? iconClass : 'opacity-75'}`} />
            </button>
          ))}
        </div>
      </div>

      {/* Right: Settings, Export, Sidebar Toggle */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="p-2 rounded-md text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer"
          title="圖資與系統設定"
          aria-label="圖資與系統設定"
        >
          <Settings className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            setIsPlaying(false)
            setExportModalOpen(true)
          }}
          title="匯出影片"
          aria-label="匯出影片"
          className="p-2 rounded-md bg-cyan-500 hover:bg-cyan-400 text-slate-950 shadow-sm shadow-cyan-500/20 transition-colors cursor-pointer"
        >
          <Film className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={toggleSidebar}
          className="p-2 rounded-md text-slate-300 hover:bg-slate-800 border border-slate-800 transition-colors cursor-pointer"
          title={sidebarCollapsed ? '展開側欄時間軸' : '收合側欄時間軸'}
          aria-label={sidebarCollapsed ? '展開側欄時間軸' : '收合側欄時間軸'}
        >
          {sidebarCollapsed ? (
            <PanelRightOpen className="w-4 h-4" />
          ) : (
            <PanelRightClose className="w-4 h-4" />
          )}
        </button>
      </div>
    </header>
  )
}
