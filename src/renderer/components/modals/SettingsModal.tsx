import React, { useEffect, useState } from 'react'
import { Check, X } from 'lucide-react'
import { OPENFREEMAP_STYLES } from '@shared/constants/defaults'
import { isSafeMapStyleUrl } from '@shared/utils/security'
import { useProjectStore } from '@renderer/store/useProjectStore'
import { useUiStore } from '@renderer/store/useUiStore'

export const SettingsModal: React.FC = () => {
  const settingsOpen = useUiStore((s) => s.settingsOpen)
  const setSettingsOpen = useUiStore((s) => s.setSettingsOpen)
  const showToast = useUiStore((s) => s.showToast)

  const currentStyleUrl = useProjectStore((s) => s.project.map.styleUrl)
  const currentRadius = useProjectStore((s) => s.project.map.clusteringRadiusMeters)
  const currentMaxGap = useProjectStore((s) => s.project.map.clusteringMaxGapMinutes)
  const setMapStyleUrl = useProjectStore((s) => s.setMapStyleUrl)
  const setMapSettings = useProjectStore((s) => s.setMapSettings)

  const [styleInput, setStyleInput] = useState(currentStyleUrl)
  const [radiusInput, setRadiusInput] = useState(String(currentRadius))
  const [maxGapInput, setMaxGapInput] = useState(String(currentMaxGap))
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (settingsOpen) {
      setStyleInput(currentStyleUrl)
      setRadiusInput(String(currentRadius))
      setMaxGapInput(String(currentMaxGap))
    }
  }, [settingsOpen, currentStyleUrl, currentRadius, currentMaxGap])

  if (!settingsOpen) {
    return null
  }

  const handleSave = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const trimmed = styleInput.trim()
    if (!trimmed) return
    if (!isSafeMapStyleUrl(trimmed)) {
      showToast('地圖樣式網址須為有效的 https://（或本機 http://localhost）URL')
      return
    }

    const parsedRadius = Math.max(20, Math.min(5000, Number(radiusInput) || 200))
    const parsedMaxGap = Math.max(5, Math.min(1440, Number(maxGapInput) || 60))

    setSaving(true)
    try {
      await window.tourRecapAPI.settings.set({
        defaultMapStyleUrl: trimmed,
        defaultClusteringRadiusMeters: parsedRadius,
        defaultClusteringMaxGapMinutes: parsedMaxGap
      })
      setMapStyleUrl(trimmed)
      setMapSettings({
        clusteringRadiusMeters: parsedRadius,
        clusteringMaxGapMinutes: parsedMaxGap
      })
      setSettingsOpen(false)
      showToast('已儲存並套用圖資與群組設定')
    } catch {
      showToast('儲存設定失敗')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg rounded-xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-100">圖資與系統設定</h2>
          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 cursor-pointer"
            aria-label="關閉設定"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-2">
              預設向量底圖樣式（OpenFreeMap 免 API Key）
            </label>
            <div className="grid grid-cols-2 gap-2 mb-3">
              <button
                type="button"
                onClick={() => setStyleInput(OPENFREEMAP_STYLES.positron)}
                className={`px-3 py-2 rounded-lg border text-left text-xs transition-colors cursor-pointer ${
                  styleInput === OPENFREEMAP_STYLES.positron
                    ? 'border-cyan-500/70 bg-cyan-500/10 text-cyan-200'
                    : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="font-semibold">Positron（預設）</div>
                <div className="text-[11px] text-slate-400 mt-0.5">極簡中性色，最適合風格改色</div>
              </button>

              <button
                type="button"
                onClick={() => setStyleInput(OPENFREEMAP_STYLES.liberty)}
                className={`px-3 py-2 rounded-lg border text-left text-xs transition-colors cursor-pointer ${
                  styleInput === OPENFREEMAP_STYLES.liberty
                    ? 'border-cyan-500/70 bg-cyan-500/10 text-cyan-200'
                    : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="font-semibold">Liberty</div>
                <div className="text-[11px] text-slate-400 mt-0.5">自然色彩地景與細節圖層</div>
              </button>
            </div>

            <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="style-url-input">
              自訂 Style JSON URL
            </label>
            <input
              id="style-url-input"
              type="url"
              value={styleInput}
              onChange={(e) => setStyleInput(e.target.value)}
              placeholder="https://tiles.openfreemap.org/styles/positron"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="pt-3 border-t border-slate-800 grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="cluster-radius-input">
                地點群組距離（公尺）
              </label>
              <input
                id="cluster-radius-input"
                type="number"
                min={20}
                max={5000}
                step={10}
                value={radiusInput}
                onChange={(e) => setRadiusInput(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
              />
              <p className="text-[11px] text-slate-500 mt-1">預設 200m（20–5000）</p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="cluster-gap-input">
                時間群組間距（分鐘）
              </label>
              <input
                id="cluster-gap-input"
                type="number"
                min={5}
                max={1440}
                step={5}
                value={maxGapInput}
                onChange={(e) => setMaxGapInput(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
              />
              <p className="text-[11px] text-slate-500 mt-1">預設 60 分鐘（5–1440）</p>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-800 rounded-lg bg-slate-950/50 border p-3 space-y-1 text-[11px] text-slate-400 leading-relaxed">
            <div className="font-medium text-slate-300">圖資與開源授權聲明</div>
            <p>
              底圖與地名資料：OpenFreeMap © OpenMapTiles · © OpenStreetMap contributors（ODbL 1.0）。
              地名搜尋採用 OpenStreetMap Nominatim。
            </p>
            <p className="text-slate-500">
              內建字體採 SIL OFL-1.1 / Apache-2.0；影音與影像處理相依 FFmpeg、libheif 與 sharp，
              完整授權清單請參閱專案根目錄 <span className="font-mono text-slate-400">THIRD-PARTY-NOTICES.md</span>。
            </p>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-800">
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="px-3 py-1.5 rounded-md text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving || !styleInput.trim()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-slate-950 disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? '儲存中…' : '套用並儲存'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
