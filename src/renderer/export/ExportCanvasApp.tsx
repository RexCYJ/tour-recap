import React, { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import maplibregl from 'maplibre-gl'
import { evaluateTimelineState } from '@shared/engine'
import type { ExportInitPayload, ExportSeekFramePayload } from '@shared/types/export'
import type { FrameState } from '@shared/types/timeline'
import {
  applyMapTheme,
  captureOriginalStyleSnapshot,
  preloadThemeFonts,
  registerRococoNodeImages
} from '@themes/applyMapTheme'
import { THEME_CONFIGS } from '@themes/themeConfigs'
import { HudOverlay } from '@renderer/components/canvas/HudOverlay'
import { MapAttributionOverlay } from '@renderer/components/canvas/MapAttributionOverlay'
import { PhotoCardOverlay } from '@renderer/components/canvas/PhotoCardOverlay'
import { ThemeAtmosphereOverlay } from '@renderer/components/canvas/ThemeAtmosphereOverlay'
import {
  ensureTimelineLayers,
  syncRouteAndNodeLayers
} from '@renderer/components/canvas/mapTimelineLayers'
import { renderVehicleMarkerElement } from '@renderer/components/canvas/vehicleIcons'

const STYLE_LOAD_TIMEOUT_MS = 20_000
const INITIAL_SETTLE_TIMEOUT_MS = 10_000
const FRAME_SETTLE_TIMEOUT_MS = 5_000
const IMAGE_DECODE_TIMEOUT_MS = 5_000

function waitFrames(count: number): Promise<void> {
  return new Promise((resolve) => {
    let remaining = Math.max(1, count)
    const tick = (): void => {
      remaining -= 1
      if (remaining <= 0) {
        resolve()
      } else {
        requestAnimationFrame(tick)
      }
    }
    requestAnimationFrame(tick)
  })
}

async function waitForMapSettled(map: maplibregl.Map, timeoutMs: number): Promise<boolean> {
  // Let MapLibre process jumpTo/GeoJSON updates and queue newly visible tiles first
  await waitFrames(1)

  const isSettled = (): boolean => {
    try {
      return Boolean(map.isStyleLoaded()) && map.areTilesLoaded() && !map.isMoving()
    } catch {
      return false
    }
  }

  if (isSettled()) {
    return false
  }

  return new Promise<boolean>((resolve) => {
    let settled = false
    const finish = (timedOut: boolean): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      map.off('idle', onCheck)
      map.off('render', onCheck)
      resolve(timedOut)
    }

    const onCheck = (): void => {
      if (isSettled()) {
        finish(false)
      }
    }

    const timer = setTimeout(() => finish(true), timeoutMs)
    map.on('idle', onCheck)
    map.on('render', onCheck)
  })
}

async function waitForImagesDecoded(
  container: HTMLElement | null,
  decodedCache: Set<string>,
  timeoutMs: number
): Promise<void> {
  if (!container) return
  const imgs = Array.from(container.querySelectorAll('img'))
  if (imgs.length === 0) return

  const tasks: Array<Promise<void>> = []
  for (const img of imgs) {
    const srcKey = img.currentSrc || img.getAttribute('src') || ''
    if (srcKey && decodedCache.has(srcKey)) {
      continue
    }

    if (img.complete) {
      if (img.naturalWidth > 0 && typeof img.decode === 'function') {
        tasks.push(
          img
            .decode()
            .then(() => {
              if (srcKey) decodedCache.add(srcKey)
            })
            .catch(() => undefined)
        )
      }
      continue
    }

    tasks.push(
      new Promise<void>((resolve) => {
        const done = (): void => {
          img.removeEventListener('load', done)
          img.removeEventListener('error', done)
          if (img.naturalWidth > 0 && typeof img.decode === 'function') {
            img
              .decode()
              .then(() => {
                if (srcKey) decodedCache.add(srcKey)
              })
              .catch(() => undefined)
              .finally(() => resolve())
          } else {
            resolve()
          }
        }
        img.addEventListener('load', done, { once: true })
        img.addEventListener('error', done, { once: true })
      })
    )
  }

  if (tasks.length === 0) return

  await Promise.race([
    Promise.allSettled(tasks),
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs))
  ])
}

export const ExportCanvasApp: React.FC = () => {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const vehicleMarkerRef = useRef<{
    marker: maplibregl.Marker
    element: HTMLDivElement
    attached: boolean
  } | null>(null)
  const sessionRef = useRef<{
    payload: ExportInitPayload
    routeScale: number
    vehicleScale: number
  } | null>(null)
  const decodedImageUrlsRef = useRef<Set<string>>(new Set())
  const lastGeoSyncKeyRef = useRef<string>('')

  const [initPayload, setInitPayload] = useState<ExportInitPayload | null>(null)
  const [frameState, setFrameState] = useState<FrameState | null>(null)

  useEffect(() => {
    document.documentElement.classList.add('export-canvas-mode')
    return () => {
      document.documentElement.classList.remove('export-canvas-mode')
    }
  }, [])

  useEffect(() => {
    const syncVehicleMarker = (map: maplibregl.Map, fs: FrameState): void => {
      const activeSession = sessionRef.current
      if (!activeSession) return

      if (!fs.vehicle) {
        if (vehicleMarkerRef.current?.attached) {
          vehicleMarkerRef.current.marker.remove()
          vehicleMarkerRef.current.attached = false
        }
        return
      }

      if (!vehicleMarkerRef.current) {
        const element = document.createElement('div')
        element.style.pointerEvents = 'none'
        element.style.zIndex = '30'
        const marker = new maplibregl.Marker({ element, anchor: 'center' })
        vehicleMarkerRef.current = { marker, element, attached: false }
      }

      const entry = vehicleMarkerRef.current
      renderVehicleMarkerElement(
        entry.element,
        fs.vehicle.mode,
        fs.vehicle.bearing,
        activeSession.payload.project.canvas.theme,
        fs.vehicle.arcAltitudeRatio ?? 0,
        activeSession.vehicleScale
      )
      entry.marker.setLngLat([fs.vehicle.lng, fs.vehicle.lat])
      if (!entry.attached) {
        entry.marker.addTo(map)
        entry.attached = true
      }
    }

    const destroyMap = (): void => {
      if (vehicleMarkerRef.current) {
        vehicleMarkerRef.current.marker.remove()
        vehicleMarkerRef.current = null
      }
      if (mapRef.current) {
        mapRef.current.remove()
        mapRef.current = null
      }
    }

    const offInit = window.tourRecapAPI.export.onCanvasInit((payload: ExportInitPayload) => {
      void (async () => {
        try {
          destroyMap()
          decodedImageUrlsRef.current.clear()
          lastGeoSyncKeyRef.current = ''

          const { project, width, height } = payload
          const minSide = Math.min(width, height)
          const routeScale = Math.max(1, minSide / 1080)
          const vehicleScale = Math.max(1, minSide / 720)
          sessionRef.current = { payload, routeScale, vehicleScale }

          const frameState0 = evaluateTimelineState(project, 0, { width, height })
          flushSync(() => {
            setInitPayload(payload)
            setFrameState(frameState0)
          })

          // Preload offline bundled fonts before MapLibre TinySDF builds CJK glyph atlases
          const extraText = project.nodes.map((n) => n.placeName).join('')
          await preloadThemeFonts(project.canvas.theme, extraText)

          const container = mapContainerRef.current
          if (!container) {
            throw new Error('找不到離屏地圖容器節點')
          }

          const map = new maplibregl.Map({
            container,
            style: project.map.styleUrl,
            center: frameState0.camera.center,
            zoom: frameState0.camera.zoom,
            pitch: frameState0.camera.pitch,
            bearing: frameState0.camera.bearing,
            attributionControl: false,
            interactive: false,
            fadeDuration: 0,
            canvasContextAttributes: {
              preserveDrawingBuffer: true
            },
            pixelRatio: 1,
            localIdeographFontFamily:
              THEME_CONFIGS[project.canvas.theme].fonts.localIdeographFontFamily
          })
          mapRef.current = map

          await new Promise<void>((resolve, reject) => {
            let settled = false
            const timer = setTimeout(() => {
              if (settled) return
              settled = true
              reject(new Error('地圖樣式載入逾時'))
            }, STYLE_LOAD_TIMEOUT_MS)

            map.once('style.load', () => {
              if (settled) return
              settled = true
              clearTimeout(timer)
              resolve()
            })

            map.on('error', (evt) => {
              if (settled || map.isStyleLoaded()) return
              settled = true
              clearTimeout(timer)
              reject(new Error(evt.error?.message || '地圖樣式載入錯誤'))
            })
          })

          map.resize()
          registerRococoNodeImages(map)
          ensureTimelineLayers(map, project.canvas.theme, routeScale)
          captureOriginalStyleSnapshot(map)
          applyMapTheme(map, project.canvas.theme, project.canvas.projection, routeScale)
          map.jumpTo({
            center: frameState0.camera.center,
            zoom: frameState0.camera.zoom,
            pitch: frameState0.camera.pitch,
            bearing: frameState0.camera.bearing,
            padding: frameState0.camera.padding
          })
          syncRouteAndNodeLayers(
            map,
            frameState0,
            project.nodes,
            project.segments,
            project.canvas.theme,
            routeScale
          )
          lastGeoSyncKeyRef.current =
            frameState0.phase === 'DWELL'
              ? `DWELL:${frameState0.activeNodeId}`
              : frameState0.phase === 'OVERVIEW'
                ? 'OVERVIEW'
                : `TRAVEL:${frameState0.activeSegmentId}:${frameState0.segmentProgress}`
          syncVehicleMarker(map, frameState0)
          map.triggerRepaint()

          await waitForMapSettled(map, INITIAL_SETTLE_TIMEOUT_MS)
          await waitForImagesDecoded(
            rootRef.current,
            decodedImageUrlsRef.current,
            IMAGE_DECODE_TIMEOUT_MS
          )
          await waitFrames(2)

          window.tourRecapAPI.export.notifyCanvasReady({ ok: true })
        } catch (err) {
          window.tourRecapAPI.export.notifyCanvasReady({
            ok: false,
            error: err instanceof Error ? err.message : String(err)
          })
        }
      })()
    })

    const offSeek = window.tourRecapAPI.export.onSeekFrame((seek: ExportSeekFramePayload) => {
      void (async () => {
        try {
          const activeSession = sessionRef.current
          const map = mapRef.current
          if (!activeSession || !map) {
            throw new Error('離屏畫布尚未初始化')
          }

          const { payload, routeScale } = activeSession
          const { project, width, height } = payload
          const nextFrame = evaluateTimelineState(project, seek.timeSec, { width, height })

          flushSync(() => {
            setFrameState(nextFrame)
          })

          map.jumpTo({
            center: nextFrame.camera.center,
            zoom: nextFrame.camera.zoom,
            pitch: nextFrame.camera.pitch,
            bearing: nextFrame.camera.bearing,
            padding: nextFrame.camera.padding
          })
          const geoSyncKey =
            nextFrame.phase === 'DWELL'
              ? `DWELL:${nextFrame.activeNodeId}`
              : nextFrame.phase === 'OVERVIEW'
                ? 'OVERVIEW'
                : `TRAVEL:${nextFrame.activeSegmentId}:${nextFrame.segmentProgress}`
          if (geoSyncKey !== lastGeoSyncKeyRef.current) {
            syncRouteAndNodeLayers(
              map,
              nextFrame,
              project.nodes,
              project.segments,
              project.canvas.theme,
              routeScale
            )
            lastGeoSyncKeyRef.current = geoSyncKey
          }
          syncVehicleMarker(map, nextFrame)
          map.triggerRepaint()

          const timedOut = await waitForMapSettled(map, FRAME_SETTLE_TIMEOUT_MS)
          await waitForImagesDecoded(
            rootRef.current,
            decodedImageUrlsRef.current,
            IMAGE_DECODE_TIMEOUT_MS
          )
          await waitFrames(2)

          window.tourRecapAPI.export.notifyFrameReady({
            frameIndex: seek.frameIndex,
            ok: true,
            timedOut
          })
        } catch (err) {
          window.tourRecapAPI.export.notifyFrameReady({
            frameIndex: seek.frameIndex,
            ok: false,
            error: err instanceof Error ? err.message : String(err)
          })
        }
      })()
    })

    return () => {
      offInit()
      offSeek()
      destroyMap()
    }
  }, [])

  const width = initPayload?.width ?? window.innerWidth
  const height = initPayload?.height ?? window.innerHeight
  const project = initPayload?.project ?? null
  const theme = project?.canvas.theme ?? 'tech'
  const bgColor = THEME_CONFIGS[theme].mapPalette.background

  return (
    <div
      ref={rootRef}
      style={{
        width: `${width}px`,
        height: `${height}px`,
        backgroundColor: bgColor
      }}
      className="relative overflow-hidden select-none"
    >
      <div ref={mapContainerRef} className="w-full h-full" />

      {project && (
        <>
          <ThemeAtmosphereOverlay theme={project.canvas.theme} />
          <PhotoCardOverlay
            frameState={frameState}
            frameWidth={width}
            frameHeight={height}
            projectOverride={project}
          />
          <HudOverlay
            frameState={frameState}
            frameWidth={width}
            frameHeight={height}
            projectOverride={project}
          />
          <MapAttributionOverlay
            frameState={frameState}
            frameWidth={width}
            frameHeight={height}
            projectOverride={project}
          />
        </>
      )}
    </div>
  )
}
