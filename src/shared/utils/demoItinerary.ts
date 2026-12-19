import type { RouteSegment, TimelineNode } from '../types/project'

export interface DemoItineraryData {
  name: string
  nodes: TimelineNode[]
  segments: RouteSegment[]
}

/**
 * Generates the SPEC Phase 3 acceptance route:
 * Taipei -> Tokyo (long-haul plane) -> Asakusa -> Skytree (short 1.5km walk) -> Vancouver (antimeridian plane).
 */
export function createPhase3DemoItinerary(): DemoItineraryData {
  const nodes: TimelineNode[] = [
    {
      id: 'demo-taipei',
      type: 'waypoint',
      timestamp: '2026-05-01T08:30:00.000Z',
      coordinate: { lat: 25.033, lng: 121.5654 },
      placeName: '台北 101',
      country: '台灣',
      city: '台北市',
      isCustomPlaceName: true,
      photoIds: [],
      dwellDurationSec: 2.0,
      clusterRadiusMeters: 0
    },
    {
      id: 'demo-tokyo',
      type: 'waypoint',
      timestamp: '2026-05-01T14:15:00.000Z',
      coordinate: { lat: 35.6812, lng: 139.7671 },
      placeName: '東京車站',
      country: '日本',
      city: '東京都',
      isCustomPlaceName: true,
      photoIds: [],
      dwellDurationSec: 2.0,
      clusterRadiusMeters: 0
    },
    {
      id: 'demo-asakusa',
      type: 'waypoint',
      timestamp: '2026-05-02T09:30:00.000Z',
      coordinate: { lat: 35.7148, lng: 139.7967 },
      placeName: '淺草寺',
      country: '日本',
      city: '東京都',
      isCustomPlaceName: true,
      photoIds: [],
      dwellDurationSec: 2.0,
      clusterRadiusMeters: 0
    },
    {
      id: 'demo-skytree',
      type: 'waypoint',
      timestamp: '2026-05-02T11:00:00.000Z',
      coordinate: { lat: 35.7101, lng: 139.8107 },
      placeName: '東京晴空塔',
      country: '日本',
      city: '東京都',
      isCustomPlaceName: true,
      photoIds: [],
      dwellDurationSec: 2.0,
      clusterRadiusMeters: 0
    },
    {
      id: 'demo-vancouver',
      type: 'waypoint',
      timestamp: '2026-05-03T16:45:00.000Z',
      coordinate: { lat: 49.2827, lng: -123.1207 },
      placeName: '溫哥華市中心',
      country: '加拿大',
      city: '溫哥華',
      isCustomPlaceName: true,
      photoIds: [],
      dwellDurationSec: 2.2,
      clusterRadiusMeters: 0
    }
  ]

  const segments: RouteSegment[] = [
    {
      id: 'demo-seg-tpe-tyo',
      fromNodeId: 'demo-taipei',
      toNodeId: 'demo-tokyo',
      transportMode: 'plane',
      durationSec: 3.5,
      speedMultiplier: 1.0
    },
    {
      id: 'demo-seg-tyo-asakusa',
      fromNodeId: 'demo-tokyo',
      toNodeId: 'demo-asakusa',
      transportMode: 'train',
      durationSec: 2.2,
      speedMultiplier: 1.0
    },
    {
      id: 'demo-seg-asakusa-skytree',
      fromNodeId: 'demo-asakusa',
      toNodeId: 'demo-skytree',
      transportMode: 'walk',
      durationSec: 2.2,
      speedMultiplier: 1.0
    },
    {
      id: 'demo-seg-skytree-yvr',
      fromNodeId: 'demo-skytree',
      toNodeId: 'demo-vancouver',
      transportMode: 'plane',
      durationSec: 4.0,
      speedMultiplier: 1.0
    }
  ]

  return {
    name: '台北 → 東京 → 溫哥華 跨太平洋示範',
    nodes,
    segments
  }
}
