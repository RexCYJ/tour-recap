import React, { useState } from 'react'
import {
  AlertTriangle,
  Check,
  Crosshair,
  ImageOff,
  Loader2,
  MapPin,
  Search,
  Trash2,
  X
} from 'lucide-react'
import type { GeocodeSearchItem } from '@shared/types/ipc'
import type { PhotoItem } from '@shared/types/project'
import { getMediaUrl } from '@shared/utils/mediaUrl'
import {
  isoToLocalDateTimeInput,
  localDateTimeInputToIso
} from '@shared/utils/timelineOps'
import { useProjectStore } from '@renderer/store/useProjectStore'
import { useUiStore } from '@renderer/store/useUiStore'

interface PendingPhotoCardProps {
  photo: PhotoItem
}

const PendingPhotoCard: React.FC<PendingPhotoCardProps> = ({ photo }) => {
  const mapPickMode = useUiStore((s) => s.mapPickMode)
  const activePendingPhotoId = useUiStore((s) => s.activePendingPhotoId)
  const selectedPendingPhotoIds = useUiStore((s) => s.selectedPendingPhotoIds)
  const setMapPickMode = useUiStore((s) => s.setMapPickMode)
  const setRelinkModalOpen = useUiStore((s) => s.setRelinkModalOpen)
  const setActivePendingPhotoId = useUiStore((s) => s.setActivePendingPhotoId)
  const togglePendingPhotoSelection = useUiStore((s) => s.togglePendingPhotoSelection)
  const setSidebarTab = useUiStore((s) => s.setSidebarTab)
  const requestMapFocus = useUiStore((s) => s.requestMapFocus)
  const showToast = useUiStore((s) => s.showToast)

  const assignPhotoLocation = useProjectStore((s) => s.assignPhotoLocation)
  const updatePhotoTimestamp = useProjectStore((s) => s.updatePhotoTimestamp)
  const deletePhoto = useProjectStore((s) => s.deletePhoto)

  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [results, setResults] = useState<GeocodeSearchItem[]>([])

  const isPickingThis =
    mapPickMode?.kind === 'assign-photo' && mapPickMode.photoId === photo.id
  const isMultiSelected = selectedPendingPhotoIds.includes(photo.id)
  const isMultiBadge = selectedPendingPhotoIds.length >= 2 && isMultiSelected
  const isActive = activePendingPhotoId === photo.id || isPickingThis || isMultiSelected

  const handleSearch = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const q = query.trim()
    if (!q) return
    setSearching(true)
    try {
      const items = await window.tourRecapAPI.geocode.search(q)
      setResults(items)
      if (items.length === 0) {
        showToast('找不到符合的地點名稱')
      }
    } catch {
      showToast('地名搜尋失敗，請稍後再試')
    } finally {
      setSearching(false)
    }
  }

  const handleSelectPlace = (item: GeocodeSearchItem): void => {
    assignPhotoLocation(
      photo.id,
      { lat: item.lat, lng: item.lng },
      {
        placeName: item.placeName,
        country: item.country,
        city: item.city
      }
    )
    setResults([])
    setQuery('')
    requestMapFocus(item.lng, item.lat, 12)
    showToast(`已將「${photo.fileName}」定位於 ${item.placeName} 並併入時間軸`)

    const remaining = Object.values(useProjectStore.getState().project.photos).filter(
      (p) => p.gps === null
    )
    if (remaining.length === 0) {
      setSidebarTab('timeline')
    }
  }

  return (
    <div
      onClick={(e) => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault()
          togglePendingPhotoSelection(photo.id)
          return
        }
        setActivePendingPhotoId(photo.id)
      }}
      className={`rounded-xl border p-2.5 space-y-2.5 transition-colors ${
        isActive
          ? 'border-cyan-500/70 bg-slate-900/95'
          : 'border-slate-800/90 bg-slate-900/60 hover:border-slate-700'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <div className="relative shrink-0">
          <img
            src={getMediaUrl(photo.thumbKey)}
            alt={photo.fileName}
            className="w-14 h-14 rounded-lg object-cover border border-slate-700 bg-slate-950"
            loading="lazy"
          />
          {isMultiBadge && (
            <span className="absolute -top-1.5 -left-1.5 w-4 h-4 rounded-full bg-cyan-500 text-slate-950 flex items-center justify-center border border-slate-950">
              <Check className="w-2.5 h-2.5 stroke-[3]" />
            </span>
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-slate-100 truncate">{photo.fileName}</span>
            {photo.missing && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  setRelinkModalOpen(true)
                }}
                className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-red-500/20 border border-red-500/50 text-[10px] text-red-300 hover:bg-red-500/30 shrink-0 cursor-pointer"
              >
                <AlertTriangle className="w-2.5 h-2.5" />
                <span>斷鏈</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5 mt-1">
            {photo.timeSource === 'mtime' && (
              <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-[10px] text-amber-300">
                <AlertTriangle className="w-2.5 h-2.5" />
                <span>檔案時間</span>
              </span>
            )}
            <input
              type="datetime-local"
              value={isoToLocalDateTimeInput(photo.capturedAt)}
              onChange={(e) => {
                const iso = localDateTimeInputToIso(e.target.value)
                if (iso) updatePhotoTimestamp(photo.id, iso)
              }}
              className="flex-1 min-w-0 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] font-mono text-slate-200 focus:outline-none focus:border-cyan-500"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            deletePhoto(photo.id)
          }}
          className="p-1 rounded hover:bg-red-500/20 text-slate-400 hover:text-red-300 cursor-pointer shrink-0"
          title="移除此相片"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          setActivePendingPhotoId(photo.id)
          setMapPickMode(isPickingThis ? null : { kind: 'assign-photo', photoId: photo.id })
        }}
        className={`w-full py-1.5 px-2.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
          isPickingThis
            ? 'bg-cyan-500 text-slate-950'
            : 'bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700'
        }`}
      >
        <Crosshair className="w-3.5 h-3.5" />
        <span>{isPickingThis ? '請點擊地圖選擇座標（點擊取消）' : '於地圖點選定位'}</span>
      </button>

      {/* Place Search */}
      <div>
        <form onSubmit={handleSearch} className="flex items-center gap-1.5">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="輸入地名搜尋補齊（如：台北101）"
            className="flex-1 min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-100 focus:outline-none focus:border-cyan-500"
          />
          <button
            type="submit"
            disabled={searching || !query.trim()}
            className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-200 disabled:opacity-50 cursor-pointer flex items-center gap-1 shrink-0"
          >
            {searching ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Search className="w-3 h-3" />
            )}
            <span>搜尋</span>
          </button>
        </form>

        {results.length > 0 && (
          <div className="mt-1.5 max-h-36 overflow-y-auto rounded-md border border-slate-800 bg-slate-950 divide-y divide-slate-800/80">
            {results.map((item, idx) => (
              <button
                key={`${item.lat}-${item.lng}-${idx}`}
                type="button"
                onClick={() => handleSelectPlace(item)}
                className="w-full px-2.5 py-1.5 text-left hover:bg-slate-800/80 flex items-start gap-1.5 cursor-pointer"
              >
                <MapPin className="w-3 h-3 text-cyan-400 mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-100 truncate">
                    {item.placeName}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">{item.displayName}</div>
                </div>
              </button>
            ))}
            <div className="px-2.5 py-1 text-[10px] text-slate-500 bg-slate-950/90">
              資料來源：© OpenStreetMap contributors (Nominatim)
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

interface BatchPendingPanelProps {
  pendingPhotos: PhotoItem[]
}

const BatchPendingPanel: React.FC<BatchPendingPanelProps> = ({ pendingPhotos }) => {
  const selectedPendingPhotoIds = useUiStore((s) => s.selectedPendingPhotoIds)
  const selectAllPendingPhotos = useUiStore((s) => s.selectAllPendingPhotos)
  const clearMultiSelection = useUiStore((s) => s.clearMultiSelection)
  const mapPickMode = useUiStore((s) => s.mapPickMode)
  const setMapPickMode = useUiStore((s) => s.setMapPickMode)
  const setSidebarTab = useUiStore((s) => s.setSidebarTab)
  const requestMapFocus = useUiStore((s) => s.requestMapFocus)
  const showToast = useUiStore((s) => s.showToast)

  const assignPhotosLocationBatch = useProjectStore((s) => s.assignPhotosLocationBatch)
  const updatePhotosTimestampBatch = useProjectStore((s) => s.updatePhotosTimestampBatch)
  const deletePhotosBatch = useProjectStore((s) => s.deletePhotosBatch)

  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [results, setResults] = useState<GeocodeSearchItem[]>([])
  const [timeInput, setTimeInput] = useState('')

  const selectedIds = selectedPendingPhotoIds.filter((id) =>
    pendingPhotos.some((p) => p.id === id)
  )
  if (selectedIds.length < 2) return null

  const isBatchPicking = mapPickMode?.kind === 'assign-photos-batch'

  const handleBatchSearch = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const q = query.trim()
    if (!q) return
    setSearching(true)
    try {
      const items = await window.tourRecapAPI.geocode.search(q)
      setResults(items)
      if (items.length === 0) {
        showToast('找不到符合的地點名稱')
      }
    } catch {
      showToast('地名搜尋失敗，請稍後再試')
    } finally {
      setSearching(false)
    }
  }

  const handleSelectBatchPlace = (item: GeocodeSearchItem): void => {
    assignPhotosLocationBatch(
      selectedIds,
      { lat: item.lat, lng: item.lng },
      {
        placeName: item.placeName,
        country: item.country,
        city: item.city
      }
    )
    setResults([])
    setQuery('')
    clearMultiSelection()
    requestMapFocus(item.lng, item.lat, 12)
    showToast(`已將 ${selectedIds.length} 張相片定位於 ${item.placeName} 並併入時間軸`)

    const remaining = Object.values(useProjectStore.getState().project.photos).filter(
      (p) => p.gps === null
    )
    if (remaining.length === 0) {
      setSidebarTab('timeline')
    }
  }

  return (
    <div className="rounded-xl border border-cyan-500/50 bg-slate-900/95 p-3 space-y-2.5 shadow-lg">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-cyan-200">
          <Check className="w-3.5 h-3.5 text-cyan-400" />
          <span>已複選 {selectedIds.length} 張待定位相片</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => selectAllPendingPhotos(pendingPhotos.map((p) => p.id))}
            className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-300 cursor-pointer"
          >
            全選
          </button>
          <button
            type="button"
            onClick={() => {
              if (isBatchPicking) setMapPickMode(null)
              clearMultiSelection()
            }}
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 cursor-pointer"
            title="取消複選"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <button
        type="button"
        onClick={() =>
          setMapPickMode(
            isBatchPicking ? null : { kind: 'assign-photos-batch', photoIds: selectedIds }
          )
        }
        className={`w-full py-1.5 px-2.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
          isBatchPicking
            ? 'bg-cyan-500 text-slate-950'
            : 'bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700'
        }`}
      >
        <Crosshair className="w-3.5 h-3.5" />
        <span>{isBatchPicking ? '請點擊地圖選擇座標（點擊取消）' : '於地圖點選批次定位'}</span>
      </button>

      <div>
        <form onSubmit={handleBatchSearch} className="flex items-center gap-1.5">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜尋地名批次定位…"
            className="flex-1 min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-100 focus:outline-none focus:border-cyan-500"
          />
          <button
            type="submit"
            disabled={searching || !query.trim()}
            className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-200 disabled:opacity-50 cursor-pointer flex items-center gap-1 shrink-0"
          >
            {searching ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Search className="w-3 h-3" />
            )}
            <span>搜尋</span>
          </button>
        </form>

        {results.length > 0 && (
          <div className="mt-1.5 max-h-32 overflow-y-auto rounded-md border border-slate-800 bg-slate-950 divide-y divide-slate-800/80">
            {results.map((item, idx) => (
              <button
                key={`${item.lat}-${item.lng}-${idx}`}
                type="button"
                onClick={() => handleSelectBatchPlace(item)}
                className="w-full px-2.5 py-1.5 text-left hover:bg-slate-800/80 flex items-start gap-1.5 cursor-pointer"
              >
                <MapPin className="w-3 h-3 text-cyan-400 mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-100 truncate">
                    {item.placeName}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">{item.displayName}</div>
                </div>
              </button>
            ))}
            <div className="px-2.5 py-1 text-[10px] text-slate-500 bg-slate-950/90">
              資料來源：© OpenStreetMap contributors (Nominatim)
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <input
          type="datetime-local"
          value={timeInput}
          onChange={(e) => setTimeInput(e.target.value)}
          className="flex-1 min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-[10px] font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
        />
        <button
          type="button"
          disabled={!timeInput}
          onClick={() => {
            const iso = localDateTimeInputToIso(timeInput)
            if (!iso) return
            updatePhotosTimestampBatch(selectedIds, iso)
            showToast(`已更新 ${selectedIds.length} 張相片時間`)
          }}
          className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-200 disabled:opacity-40 cursor-pointer shrink-0"
        >
          套用時間
        </button>
      </div>

      <div className="pt-1.5 border-t border-slate-800 flex justify-end">
        <button
          type="button"
          onClick={() => {
            const count = selectedIds.length
            deletePhotosBatch(selectedIds)
            clearMultiSelection()
            showToast(`已移除 ${count} 張待定位相片`)
          }}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-red-300 hover:bg-red-500/15 border border-red-500/30 cursor-pointer"
        >
          <Trash2 className="w-3 h-3" />
          <span>移除所選相片</span>
        </button>
      </div>
    </div>
  )
}

interface PendingPhotosTabProps {
  pendingPhotos: PhotoItem[]
}

export const PendingPhotosTab: React.FC<PendingPhotosTabProps> = ({ pendingPhotos }) => {
  if (pendingPhotos.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/40 p-5 text-center">
        <ImageOff className="w-7 h-7 text-slate-500 mx-auto mb-2.5" />
        <div className="text-sm font-medium text-slate-200">無待定位相片</div>
        <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
          缺少 GPS 座標的相片會自動歸類於此，可透過地圖點擊座標或地名搜尋快速補齊，補齊後自動依時間併入主時間軸。
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-2.5">
      <div className="text-[11px] text-slate-400 px-0.5">
        以下 {pendingPhotos.length} 張相片缺少 GPS 資訊（按住 Ctrl 點選可批次定位）。
      </div>
      <BatchPendingPanel pendingPhotos={pendingPhotos} />
      {pendingPhotos.map((photo) => (
        <PendingPhotoCard key={photo.id} photo={photo} />
      ))}
    </div>
  )
}
