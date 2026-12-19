import React from 'react'
import { AlertTriangle, CheckCircle2, FileSearch, FolderSearch, X } from 'lucide-react'
import {
  runRelinkMissingFolder,
  runRelinkSinglePhoto
} from '@renderer/services/projectWorkflow'
import { useProjectStore } from '@renderer/store/useProjectStore'
import { useUiStore } from '@renderer/store/useUiStore'

export const RelinkPhotosModal: React.FC = () => {
  const isOpen = useUiStore((s) => s.relinkModalOpen)
  const setRelinkModalOpen = useUiStore((s) => s.setRelinkModalOpen)
  const photos = useProjectStore((s) => s.project.photos)

  if (!isOpen) return null

  const missingPhotos = Object.values(photos).filter((p) => p.missing)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
      <div className="w-full max-w-xl rounded-xl border border-amber-500/40 bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              原圖路徑修復（{missingPhotos.length} 張遺失）
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setRelinkModalOpen(false)}
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 cursor-pointer"
            aria-label="關閉修復視窗"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex-1 min-h-0 flex flex-col gap-4">
          {missingPhotos.length === 0 ? (
            <div className="py-8 flex flex-col items-center justify-center text-center gap-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-400" />
              <div className="text-sm font-medium text-slate-100">所有原圖連結均已正常</div>
              <p className="text-xs text-slate-400">可關閉此視窗繼續編輯或匯出影片。</p>
            </div>
          ) : (
            <>
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-amber-100 leading-relaxed">
                  偵測到部分原始相片已被移動、重新命名或移除。選擇新的根資料夾即可遞迴比對檔名並批次修復所有縮圖快取。
                </p>
                <button
                  type="button"
                  onClick={() => void runRelinkMissingFolder()}
                  className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <FolderSearch className="w-3.5 h-3.5" />
                  <span>重新指定資料夾</span>
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/70 divide-y divide-slate-800/80">
                {missingPhotos.map((photo) => (
                  <div
                    key={photo.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-900/70"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-slate-100 truncate">
                        {photo.fileName}
                      </div>
                      <div
                        className="text-[11px] font-mono text-slate-500 truncate mt-0.5"
                        title={photo.sourcePath}
                      >
                        {photo.sourcePath}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void runRelinkSinglePhoto(photo.id)}
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-700 bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 transition-colors cursor-pointer"
                    >
                      <FileSearch className="w-3 h-3 text-cyan-400" />
                      <span>指定檔案</span>
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setRelinkModalOpen(false)}
            className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
          >
            {missingPhotos.length === 0 ? '完成' : '稍後處理'}
          </button>
        </div>
      </div>
    </div>
  )
}
