import { useProjectStore } from '@renderer/store/useProjectStore'
import { useUiStore } from '@renderer/store/useUiStore'

function getFileBaseName(filePath: string): string {
  const parts = filePath.split(/[\\/]/)
  return parts[parts.length - 1] || filePath
}

export function runNewProject(): void {
  const ui = useUiStore.getState()
  useProjectStore.getState().newProject()
  ui.resetSelectionState()
  ui.setRelinkModalOpen(false)
  ui.showToast('已建立新空白旅遊專案')
}

export async function runSaveProject(options?: { saveAs?: boolean }): Promise<boolean> {
  const api = window.tourRecapAPI?.project
  const ui = useUiStore.getState()
  if (!api) return false

  const store = useProjectStore.getState()
  try {
    const res = await api.save({
      project: store.project,
      filePath: store.currentFilePath,
      saveAs: options?.saveAs
    })
    if (res.canceled || !res.filePath) {
      return false
    }
    store.markSaved(res.filePath, res.savedAt ?? new Date().toISOString())
    ui.showToast(`已儲存專案：${getFileBaseName(res.filePath)}`)
    return true
  } catch (err) {
    const msg = err instanceof Error ? err.message : '未知錯誤'
    ui.showToast(`儲存專案失敗：${msg}`)
    return false
  }
}

export async function runOpenProject(filePath?: string | null): Promise<boolean> {
  const api = window.tourRecapAPI?.project
  const ui = useUiStore.getState()
  if (!api) return false

  try {
    const res = await api.open(filePath)
    if (res.canceled || !res.project || !res.filePath) {
      return false
    }

    useProjectStore.getState().loadProject(res.project, res.filePath)
    ui.resetSelectionState()
    ui.setSidebarTab(res.project.nodes.length > 0 ? 'timeline' : 'pending')

    const missingCount = res.missingPhotoIds?.length ?? 0
    const regeneratedCount = res.regeneratedCount ?? 0

    if (res.project.nodes.length > 0) {
      ui.setSelectedNodeId(res.project.nodes[0].id)
      ui.requestMapFitBounds()
    }

    if (missingCount > 0) {
      ui.setRelinkModalOpen(true)
      ui.showToast(`已開啟專案，偵測到 ${missingCount} 張原圖遺失或移動`)
    } else if (regeneratedCount > 0) {
      ui.setRelinkModalOpen(false)
      ui.showToast(
        `已開啟專案：${getFileBaseName(res.filePath)}（已重建 ${regeneratedCount} 張縮圖快取）`
      )
    } else {
      ui.setRelinkModalOpen(false)
      ui.showToast(`已開啟專案：${getFileBaseName(res.filePath)}`)
    }

    return true
  } catch (err) {
    const msg = err instanceof Error ? err.message : '未知錯誤'
    ui.showToast(`開啟專案失敗：${msg}`)
    return false
  }
}

export async function runRelinkMissingFolder(): Promise<void> {
  const api = window.tourRecapAPI?.project
  const ui = useUiStore.getState()
  if (!api) return

  const store = useProjectStore.getState()
  const missingIds = Object.values(store.project.photos)
    .filter((p) => p.missing)
    .map((p) => p.id)
  if (missingIds.length === 0) {
    ui.setRelinkModalOpen(false)
    return
  }

  try {
    const res = await api.relinkFolder({
      photos: store.project.photos,
      missingPhotoIds: missingIds
    })
    if (res.canceled) return

    const relinkedCount = res.relinkedIds?.length ?? 0
    const remainingCount = res.remainingMissingIds?.length ?? 0

    if (res.updatedPhotos && relinkedCount > 0) {
      store.applyRelinkedPhotos(res.updatedPhotos)
    }

    if (remainingCount === 0 && relinkedCount > 0) {
      ui.setRelinkModalOpen(false)
      ui.showToast(`已修復全部 ${relinkedCount} 張遺失原圖`)
    } else if (relinkedCount > 0) {
      ui.showToast(`已修復 ${relinkedCount} 張，尚餘 ${remainingCount} 張未找到`)
    } else {
      ui.showToast('所選資料夾中未找到相符檔名的相片')
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : '未知錯誤'
    ui.showToast(`批次修復失敗：${msg}`)
  }
}

export async function runRelinkSinglePhoto(photoId: string): Promise<void> {
  const api = window.tourRecapAPI?.project
  const ui = useUiStore.getState()
  if (!api) return

  const store = useProjectStore.getState()
  const photo = store.project.photos[photoId]
  if (!photo) return

  try {
    const res = await api.relinkFile({ photo })
    if (res.canceled || !res.updatedPhoto) return

    store.applyRelinkedPhotos({ [photoId]: res.updatedPhoto })
    const remaining = Object.values(useProjectStore.getState().project.photos).filter(
      (p) => p.missing
    ).length

    if (remaining === 0) {
      ui.setRelinkModalOpen(false)
      ui.showToast(`已修復「${res.updatedPhoto.fileName}」，所有原圖已就緒`)
    } else {
      ui.showToast(`已修復「${res.updatedPhoto.fileName}」，尚餘 ${remaining} 張`)
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : '未知錯誤'
    ui.showToast(`重新指定檔案失敗：${msg}`)
  }
}
