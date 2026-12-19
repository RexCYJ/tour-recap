import React, { useEffect } from 'react'
import { MainLayout } from './components/layout/MainLayout'
import { useProjectStore } from './store/useProjectStore'
import { useUiStore } from './store/useUiStore'

export const App: React.FC = () => {
  const projectName = useProjectStore((s) => s.project.name)
  const isDirty = useProjectStore((s) => s.isDirty)
  const setMapStyleUrl = useProjectStore((s) => s.setMapStyleUrl)
  const setMapSettings = useProjectStore((s) => s.setMapSettings)
  const setImportProgress = useUiStore((s) => s.setImportProgress)

  useEffect(() => {
    const title = `${projectName}${isDirty ? ' *' : ''} — Tour Recap`
    document.title = title
    void window.tourRecapAPI?.app?.setTitle?.(title)
  }, [projectName, isDirty])

  useEffect(() => {
    let active = true
    window.tourRecapAPI?.settings
      .get()
      .then((settings) => {
        if (!active || !settings) return
        if (settings.defaultMapStyleUrl) {
          setMapStyleUrl(settings.defaultMapStyleUrl)
        }
        setMapSettings({
          clusteringRadiusMeters: settings.defaultClusteringRadiusMeters,
          clusteringMaxGapMinutes: settings.defaultClusteringMaxGapMinutes
        })
      })
      .catch(() => undefined)

    return () => {
      active = false
    }
  }, [setMapSettings, setMapStyleUrl])

  useEffect(() => {
    if (!window.tourRecapAPI?.photos?.onImportProgress) return
    return window.tourRecapAPI.photos.onImportProgress((progress) => {
      if (!useUiStore.getState().isImporting) return
      setImportProgress(progress)
    })
  }, [setImportProgress])

  return <MainLayout />
}

export default App
