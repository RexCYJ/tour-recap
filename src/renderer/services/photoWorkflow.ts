import { useProjectStore } from '@renderer/store/useProjectStore'
import { useUiStore } from '@renderer/store/useUiStore'

export function performUndo(): boolean {
  const { undone, label } = useProjectStore.getState().undo()
  if (!undone) {
    return false
  }

  const project = useProjectStore.getState().project
  const validNodeIds = new Set(project.nodes.map((n) => n.id))
  const validSegmentIds = new Set(project.segments.map((s) => s.id))
  const validPendingPhotoIds = new Set(
    Object.values(project.photos)
      .filter((p) => p.gps === null)
      .map((p) => p.id)
  )

  const ui = useUiStore.getState()
  ui.pruneSelections(validNodeIds, validSegmentIds, validPendingPhotoIds)
  ui.showToast(label ? `已返回上一步：${label}` : '已返回上一步')
  return true
}

export async function runReverseGeocodeForNodes(nodeIds: string[]): Promise<void> {
  const uniqueIds = Array.from(new Set(nodeIds))
  if (uniqueIds.length === 0 || !window.tourRecapAPI?.geocode) return

  const ui = useUiStore.getState()

  for (const nodeId of uniqueIds) {
    const node = useProjectStore.getState().project.nodes.find((n) => n.id === nodeId)
    if (!node || node.isCustomPlaceName) continue

    ui.setNodeGeocoding(nodeId, true)
    try {
      const result = await window.tourRecapAPI.geocode.reverse(
        node.coordinate.lat,
        node.coordinate.lng
      )
      if (result) {
        useProjectStore.getState().applyGeocodeResultToNode(nodeId, result)
      }
    } catch {
      // Non-fatal: coordinate fallback label remains
    } finally {
      ui.setNodeGeocoding(nodeId, false)
    }
  }
}

export async function runImportPaths(paths: string[]): Promise<void> {
  const cleaned = paths.filter((p) => p && p.trim().length > 0)
  if (cleaned.length === 0 || !window.tourRecapAPI?.photos) return

  const ui = useUiStore.getState()
  ui.setIsImporting(true)
  ui.setImportProgress({ total: 0, processed: 0, currentFile: '掃描檔案中…' })

  try {
    const result = await window.tourRecapAPI.photos.importPaths(cleaned)
    ui.setIsImporting(false)

    if (result.imported.length === 0 && result.skipped.length === 0) {
      ui.showToast('未在選取路徑中找到支援的相片格式 (JPG / PNG / WebP / HEIC)')
      return
    }

    const summary = useProjectStore.getState().importPhotos(result.imported)
    const parts: string[] = []
    if (summary.addedCount > 0) {
      parts.push(`已匯入 ${summary.addedCount} 張相片`)
    }
    if (summary.pendingCount > 0) {
      parts.push(`${summary.pendingCount} 張無 GPS 歸入「待定位」`)
    }
    if (summary.duplicateCount > 0) {
      parts.push(`略過 ${summary.duplicateCount} 張重複相片`)
    }
    if (result.skipped.length > 0) {
      parts.push(`${result.skipped.length} 張解碼失敗`)
    }

    ui.showToast(parts.join(' · ') || '相片匯入完成')

    if (summary.newNodeIds.length > 0) {
      ui.setSidebarTab('timeline')
      if (!useUiStore.getState().selectedNodeId) {
        ui.setSelectedNodeId(summary.newNodeIds[0])
      }
      ui.requestMapFitBounds()
      void runReverseGeocodeForNodes(summary.newNodeIds)
    } else if (summary.pendingCount > 0) {
      ui.setSidebarTab('pending')
      const firstPending = Object.values(useProjectStore.getState().project.photos).find(
        (p) => p.gps === null
      )
      if (firstPending) {
        ui.setActivePendingPhotoId(firstPending.id)
      }
    }
  } catch (err) {
    ui.setIsImporting(false)
    const msg = err instanceof Error ? err.message : '未知錯誤'
    ui.showToast(`相片匯入失敗：${msg}`)
  } finally {
    useUiStore.getState().setIsImporting(false)
  }
}
