import React, { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react'
import { runReverseGeocodeForNodes } from '@renderer/services/photoWorkflow'
import { useProjectStore } from '@renderer/store/useProjectStore'
import { useUiStore } from '@renderer/store/useUiStore'
import type { ProjectionMode, RouteSegment, ThemeId, TimelineNode } from '@shared/types/project'
import type { FrameState } from '@shared/types/timeline'
import {
  applyMapTheme,
  captureOriginalStyleSnapshot,
  clearOriginalStyleSnapshot,
  preloadThemeFonts,
  registerRococoNodeImages
} from '@themes/applyMapTheme'
import { THEME_CONFIGS } from '@themes/themeConfigs'
import { syncRouteAndNodeLayers } from './mapTimelineLayers'
import { renderVehicleMarkerElement } from './vehicleIcons'

function styleMarkerBadge(
  badge: HTMLDivElement,
  index: number,
  isWaypoint: boolean,
  isSelected: boolean,
  isEditingLocation: boolean,
  title: string,
  themeId: ThemeId
): void {
  const editPalette = THEME_CONFIGS[themeId].editMarker
  badge.title = isEditingLocation
    ? `${index + 1}. ${title}（拖曳調整位置，或點擊地圖設定新位置）`
    : `${index + 1}. ${title}（點擊選取節點）`
  badge.textContent = String(index + 1)

  const baseColor = isWaypoint ? editPalette.waypointClass : editPalette.photoClass
  const highlightRing = isEditingLocation
    ? `ring-3 scale-120 ${editPalette.activeRingClass}`
    : isSelected
      ? 'ring-3 ring-white scale-115 shadow-[0_0_16px_rgba(255,255,255,0.65)]'
      : 'shadow-lg hover:scale-110'
  const cursorClass = isEditingLocation
    ? 'cursor-grab active:cursor-grabbing'
    : 'cursor-pointer'
  const shapeClass =
    themeId === 'rococo' && !isWaypoint ? 'rounded-sm rotate-45' : isWaypoint ? 'rounded-md' : 'rounded-full'

  badge.className = `w-6 h-6 flex items-center justify-center text-[11px] font-bold border select-none transition-transform ${cursorClass} ${shapeClass} ${baseColor} ${highlightRing}`
  if (themeId === 'rococo' && !isWaypoint) {
    badge.textContent = ''
    const span = document.createElement('span')
    span.style.transform = 'rotate(-45deg)'
    span.style.display = 'inline-block'
    span.style.lineHeight = '1'
    span.textContent = String(index + 1)
    badge.appendChild(span)
  }
}

interface MapCanvasProps {
  frameState: FrameState | null
}

export const MapCanvas: React.FC<MapCanvasProps> = ({ frameState }) => {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const markersRef = useRef<
    Map<string, { marker: maplibregl.Marker; wrapper: HTMLDivElement; badge: HTMLDivElement }>
  >(new Map())
  const vehicleMarkerRef = useRef<{
    marker: maplibregl.Marker
    element: HTMLDivElement
    attached: boolean
  } | null>(null)
  const isStyleLoadedRef = useRef(false)
  const appliedStyleUrlRef = useRef<string>('')

  const styleUrl = useProjectStore((s) => s.project.map.styleUrl)
  const projection = useProjectStore((s) => s.project.canvas.projection)
  const theme = useProjectStore((s) => s.project.canvas.theme)
  const nodes = useProjectStore((s) => s.project.nodes)
  const segments = useProjectStore((s) => s.project.segments)

  const selectedNodeIds = useUiStore((s) => s.selectedNodeIds)
  const mapPickMode = useUiStore((s) => s.mapPickMode)
  const mapFocusRequest = useUiStore((s) => s.mapFocusRequest)
  const mapFitBoundsNonce = useUiStore((s) => s.mapFitBoundsNonce)
  const setCameraTelemetry = useUiStore((s) => s.setCameraTelemetry)

  const projectionRef = useRef<ProjectionMode>(projection)
  const themeRef = useRef<ThemeId>(theme)
  const nodesRef = useRef<TimelineNode[]>(nodes)
  const segmentsRef = useRef<RouteSegment[]>(segments)
  const mapPickModeRef = useRef(mapPickMode)
  const frameStateRef = useRef<FrameState | null>(frameState)

  projectionRef.current = projection
  themeRef.current = theme
  nodesRef.current = nodes
  segmentsRef.current = segments
  mapPickModeRef.current = mapPickMode
  frameStateRef.current = frameState

  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadNonce, setReloadNonce] = useState(0)

  // Initialize MapLibre GL map instance once (or on explicit retry)
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    setIsLoading(true)
    setLoadError(null)
    isStyleLoadedRef.current = false
    appliedStyleUrlRef.current = styleUrl

    const map = new maplibregl.Map({
      container,
      style: styleUrl,
      center: [121.5654, 25.033],
      zoom: 2.4,
      pitch: 0,
      bearing: 0,
      attributionControl: false,
      localIdeographFontFamily: THEME_CONFIGS[themeRef.current].fonts.localIdeographFontFamily
    })

    mapRef.current = map

    const syncTelemetry = (): void => {
      const center = map.getCenter()
      setCameraTelemetry({
        lng: center.lng,
        lat: center.lat,
        zoom: map.getZoom(),
        pitch: map.getPitch()
      })
    }

    const syncVehicleMarker = (fs: FrameState | null): void => {
      if (!fs || !fs.vehicle) {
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
        themeRef.current,
        fs.vehicle.arcAltitudeRatio ?? 0
      )
      entry.marker.setLngLat([fs.vehicle.lng, fs.vehicle.lat])
      if (!entry.attached) {
        entry.marker.addTo(map)
        entry.attached = true
      }
    }

    const handleUserCameraOverride = (ev: { originalEvent?: unknown }): void => {
      if (!ev.originalEvent) return
      const ui = useUiStore.getState()
      if (ui.cameraControlMode === 'timeline' || ui.isPlaying) {
        ui.setIsPlaying(false)
        ui.setCameraControlMode('free')
      }
    }

    map.on('dragstart', handleUserCameraOverride)
    map.on('wheel', handleUserCameraOverride)
    map.on('touchstart', handleUserCameraOverride)

    map.on('style.load', () => {
      isStyleLoadedRef.current = true
      const currentFrame = frameStateRef.current
      if (currentFrame) {
        map.jumpTo({
          center: currentFrame.camera.center,
          zoom: currentFrame.camera.zoom,
          pitch: currentFrame.camera.pitch,
          bearing: currentFrame.camera.bearing,
          padding: currentFrame.camera.padding
        })
      } else {
        map.setPadding({ top: 0, right: 0, bottom: 0, left: 0 })
      }
      syncRouteAndNodeLayers(
        map,
        currentFrame,
        nodesRef.current,
        segmentsRef.current,
        themeRef.current
      )
      captureOriginalStyleSnapshot(map)
      applyMapTheme(map, themeRef.current, projectionRef.current)
      syncVehicleMarker(currentFrame)
      setIsLoading(false)
      setLoadError(null)
      syncTelemetry()
    })

    map.on('load', () => {
      setIsLoading(false)
      setLoadError(null)
      syncTelemetry()
    })

    map.on('idle', () => {
      if (isStyleLoadedRef.current) {
        setIsLoading(false)
      }
    })

    map.on('move', syncTelemetry)

    map.on('click', (e) => {
      const pick = mapPickModeRef.current
      if (!pick) return

      const coord = { lat: e.lngLat.lat, lng: e.lngLat.lng }
      const projectStore = useProjectStore.getState()
      const uiStore = useUiStore.getState()

      if (pick.kind === 'assign-photo') {
        const { affectedNodeIds } = projectStore.assignPhotoLocation(pick.photoId, coord)
        uiStore.setMapPickMode(null)
        const remainingPending = Object.values(useProjectStore.getState().project.photos).filter(
          (p) => p.gps === null
        )
        if (remainingPending.length === 0) {
          uiStore.setSidebarTab('timeline')
        }
        uiStore.showToast('已指定相片座標並併入時間軸')
        if (affectedNodeIds.length > 0) {
          void runReverseGeocodeForNodes(affectedNodeIds)
        }
      } else if (pick.kind === 'assign-photos-batch') {
        const { affectedNodeIds } = projectStore.assignPhotosLocationBatch(pick.photoIds, coord)
        uiStore.setMapPickMode(null)
        uiStore.clearMultiSelection()
        const remainingPending = Object.values(useProjectStore.getState().project.photos).filter(
          (p) => p.gps === null
        )
        if (remainingPending.length === 0) {
          uiStore.setSidebarTab('timeline')
        }
        uiStore.showToast(`已批次定位 ${pick.photoIds.length} 張相片並併入時間軸`)
        if (affectedNodeIds.length > 0) {
          void runReverseGeocodeForNodes(affectedNodeIds)
        }
      } else if (pick.kind === 'move-node') {
        const target = projectStore.project.nodes.find((n) => n.id === pick.nodeId)
        projectStore.updateNodeCoordinate(pick.nodeId, coord)
        uiStore.setMapPickMode(null)
        uiStore.showToast('已更新節點座標')
        if (target && !target.isCustomPlaceName) {
          void runReverseGeocodeForNodes([pick.nodeId])
        }
      } else if (pick.kind === 'move-nodes-batch') {
        const targetNodes = projectStore.project.nodes.filter((n) => pick.nodeIds.includes(n.id))
        projectStore.updateNodesBatch(pick.nodeIds, { coordinate: coord }, '批次更新節點座標')
        uiStore.setMapPickMode(null)
        uiStore.showToast(`已批次更新 ${pick.nodeIds.length} 個節點座標`)
        const toGeocode = targetNodes.filter((n) => !n.isCustomPlaceName).map((n) => n.id)
        if (toGeocode.length > 0) {
          void runReverseGeocodeForNodes(toGeocode)
        }
      } else if (pick.kind === 'add-waypoint') {
        const existingNodes = projectStore.project.nodes
        const anchorNode =
          existingNodes.find((n) => n.id === uiStore.selectedNodeId) ??
          existingNodes[existingNodes.length - 1]
        const baseMs = anchorNode ? Date.parse(anchorNode.timestamp) : Date.now()
        const nextIso = new Date(
          (Number.isFinite(baseMs) ? baseMs : Date.now()) + 30 * 60_000
        ).toISOString()

        const newNodeId = projectStore.addWaypoint({
          coordinate: coord,
          timestamp: nextIso
        })
        uiStore.setMapPickMode(null)
        uiStore.setSidebarTab('timeline')
        uiStore.setSelectedNodeId(newNodeId)
        uiStore.setExpandedNodeId(newNodeId)
        uiStore.showToast('已新增途經點')
        void runReverseGeocodeForNodes([newNodeId])
      }
    })

    map.on('error', (evt) => {
      if (!isStyleLoadedRef.current) {
        const msg = evt.error?.message || '無法載入地圖圖磚樣式，請檢查網路連線或設定中的 Style URL。'
        setLoadError(msg)
        setIsLoading(false)
      }
    })

    const resizeObserver = new ResizeObserver(() => {
      map.resize()
    })
    resizeObserver.observe(container)

    const markerStore = markersRef.current
    return () => {
      resizeObserver.disconnect()
      if (vehicleMarkerRef.current) {
        vehicleMarkerRef.current.marker.remove()
        vehicleMarkerRef.current = null
      }
      for (const entry of markerStore.values()) {
        entry.marker.remove()
      }
      markerStore.clear()
      map.remove()
      mapRef.current = null
      isStyleLoadedRef.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadNonce])

  // Switch styleUrl dynamically without destroying the map instance
  useEffect(() => {
    const map = mapRef.current
    if (!map || appliedStyleUrlRef.current === styleUrl) return

    appliedStyleUrlRef.current = styleUrl
    isStyleLoadedRef.current = false
    clearOriginalStyleSnapshot(map)
    setIsLoading(true)
    setLoadError(null)
    map.setStyle(styleUrl, { diff: false })
  }, [styleUrl])

  // Dynamically apply full theme (palette, labels, sky, projection, routes, nodes)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const extraText = nodes.map((n) => n.placeName).join('')
    void preloadThemeFonts(theme, extraText)

    if (isStyleLoadedRef.current) {
      registerRococoNodeImages(map)
      applyMapTheme(map, theme, projection)
    }
  }, [projection, theme, nodes])

  // Refresh MapLibre local glyph atlas when offline font unicode-range chunks finish loading
  useEffect(() => {
    if (typeof document === 'undefined' || !('fonts' in document)) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const handleFontsLoaded = (): void => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        const map = mapRef.current
        if (!map || !isStyleLoadedRef.current) return
        try {
          map.setGlyphs(null)
          applyMapTheme(map, themeRef.current, projectionRef.current)
          map.triggerRepaint()
        } catch {
          // Ignore during style teardown
        }
      }, 120)
    }

    document.fonts.addEventListener('loadingdone', handleFontsLoaded)
    return () => {
      if (timer) clearTimeout(timer)
      document.fonts.removeEventListener('loadingdone', handleFontsLoaded)
    }
  }, [])

  // Deterministic timeline camera jumpTo, route GeoJSON, and vehicle marker sync
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (frameState) {
      map.jumpTo({
        center: frameState.camera.center,
        zoom: frameState.camera.zoom,
        pitch: frameState.camera.pitch,
        bearing: frameState.camera.bearing,
        padding: frameState.camera.padding
      })
    } else if (isStyleLoadedRef.current) {
      map.setPadding({ top: 0, right: 0, bottom: 0, left: 0 })
    }

    if (isStyleLoadedRef.current) {
      syncRouteAndNodeLayers(map, frameState, nodes, segments, theme)
    }

    if (!frameState || !frameState.vehicle) {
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
      frameState.vehicle.mode,
      frameState.vehicle.bearing,
      theme,
      frameState.vehicle.arcAltitudeRatio ?? 0
    )
    entry.marker.setLngLat([frameState.vehicle.lng, frameState.vehicle.lat])
    if (!entry.attached) {
      entry.marker.addTo(map)
      entry.attached = true
    }
  }, [frameState, nodes, segments, theme])

  // Sync interactive node markers (hidden during deterministic timeline playback/scrubbing)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const hideEditMarkers = frameState !== null
    const activeIds = new Set(nodes.map((n) => n.id))
    for (const [id, entry] of markersRef.current.entries()) {
      if (!activeIds.has(id)) {
        entry.marker.remove()
        markersRef.current.delete(id)
      }
    }

    nodes.forEach((node, index) => {
      const isSelected = selectedNodeIds.includes(node.id)
      const isWaypoint = node.type === 'waypoint'
      const isEditingLocation =
        mapPickMode?.kind === 'move-node' && mapPickMode.nodeId === node.id
      const existing = markersRef.current.get(node.id)

      if (existing) {
        existing.marker.setLngLat([node.coordinate.lng, node.coordinate.lat])
        existing.marker.setDraggable(isEditingLocation)
        existing.wrapper.style.display = hideEditMarkers ? 'none' : ''
        existing.wrapper.style.zIndex = isEditingLocation ? '20' : isSelected ? '10' : '1'
        styleMarkerBadge(
          existing.badge,
          index,
          isWaypoint,
          isSelected,
          isEditingLocation,
          node.placeName,
          theme
        )
      } else {
        // Keep wrapper untouched so MapLibre preserves .maplibregl-marker positioning & transform
        const wrapper = document.createElement('div')
        wrapper.style.display = hideEditMarkers ? 'none' : ''
        wrapper.style.zIndex = isEditingLocation ? '20' : isSelected ? '10' : '1'
        const badge = document.createElement('div')
        styleMarkerBadge(badge, index, isWaypoint, isSelected, isEditingLocation, node.placeName, theme)
        wrapper.appendChild(badge)

        badge.addEventListener('click', (ev) => {
          if (mapPickModeRef.current) return
          ev.stopPropagation()
          const ui = useUiStore.getState()
          ui.setSidebarTab('timeline')
          if (ev.ctrlKey || ev.metaKey) {
            ui.toggleNodeSelection(node.id)
          } else {
            ui.selectSingleNode(node.id)
            ui.setExpandedNodeId(node.id)
          }
        })

        const marker = new maplibregl.Marker({
          element: wrapper,
          anchor: 'center',
          draggable: isEditingLocation
        })
          .setLngLat([node.coordinate.lng, node.coordinate.lat])
          .addTo(map)

        marker.on('dragend', () => {
          const pick = mapPickModeRef.current
          if (!pick || pick.kind !== 'move-node' || pick.nodeId !== node.id) {
            return
          }
          const lngLat = marker.getLngLat()
          const current = useProjectStore
            .getState()
            .project.nodes.find((n) => n.id === node.id)
          useProjectStore
            .getState()
            .updateNodeCoordinate(node.id, { lat: lngLat.lat, lng: lngLat.lng })
          const ui = useUiStore.getState()
          ui.setMapPickMode(null)
          ui.showToast('已拖曳更新節點座標')
          if (current && !current.isCustomPlaceName) {
            void runReverseGeocodeForNodes([node.id])
          }
        })

        markersRef.current.set(node.id, { marker, wrapper, badge })
      }
    })
  }, [nodes, selectedNodeIds, mapPickMode, frameState, theme])

  // Cursor hint during map pick mode
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    map.getCanvas().style.cursor = mapPickMode ? 'crosshair' : ''
  }, [mapPickMode])

  // Focus camera on a specific node
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapFocusRequest) return
    map.easeTo({
      center: [mapFocusRequest.lng, mapFocusRequest.lat],
      zoom: Math.max(map.getZoom(), mapFocusRequest.zoom ?? 12),
      duration: 450
    })
  }, [mapFocusRequest])

  // Fit bounds when newly importing a batch of nodes
  useEffect(() => {
    const map = mapRef.current
    if (!map || mapFitBoundsNonce === 0) return
    const currentNodes = nodesRef.current
    if (currentNodes.length === 0) return

    if (currentNodes.length === 1) {
      map.easeTo({
        center: [currentNodes[0].coordinate.lng, currentNodes[0].coordinate.lat],
        zoom: 11,
        duration: 500
      })
      return
    }

    const bounds = new maplibregl.LngLatBounds()
    for (const node of currentNodes) {
      bounds.extend([node.coordinate.lng, node.coordinate.lat])
    }
    map.fitBounds(bounds, {
      padding: 64,
      maxZoom: 13,
      duration: 600
    })
  }, [mapFitBoundsNonce])

  return (
    <div
      style={{ backgroundColor: THEME_CONFIGS[theme].mapPalette.background }}
      className="relative w-full h-full"
    >
      <div ref={containerRef} className="w-full h-full" />

      {isLoading && !loadError && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/35 backdrop-blur-[1px]">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900/90 border border-slate-700/80 text-xs text-slate-200 shadow-lg">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
            <span>載入向量圖磚中…</span>
          </div>
        </div>
      )}

      {loadError && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/80 p-4">
          <div className="max-w-sm rounded-xl border border-amber-500/40 bg-slate-900/95 p-4 text-center shadow-2xl">
            <AlertTriangle className="w-6 h-6 text-amber-400 mx-auto mb-2" />
            <div className="text-sm font-semibold text-slate-100 mb-1">地圖樣式載入失敗</div>
            <p className="text-xs text-slate-400 mb-3 break-words">{loadError}</p>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-xs font-medium text-amber-200 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>重新載入地圖</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
