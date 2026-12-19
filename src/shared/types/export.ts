import type { TourProject } from './project'

export type ResolutionPreset = '1080p' | '1440p' | '2160p'

export type AspectKey = '16:9' | '9:16' | '4:3' | '3:4' | '1:1'

export interface ResolutionSpec {
  width: number
  height: number
  label: string
}

export type VideoEncoderId = 'libx264' | 'h264_nvenc' | 'h264_qsv' | 'h264_amf'

export type ExportQualityPreset = 'compact' | 'balanced' | 'high'

export interface ExportEncoderOption {
  id: VideoEncoderId
  label: string
  hardware: boolean
  available: boolean
}

export interface ExportConfig {
  outputPath: string
  resolution: ResolutionPreset
  aspectKey: AspectKey
  fps: 30 | 60
  encoder: VideoEncoderId
  quality?: ExportQualityPreset
}

export interface ExportProgress {
  frameIndex: number
  totalFrames: number
  fpsAvg: number
  etaSec: number
  phase: 'preparing' | 'rendering' | 'finalizing'
}

export interface ExportResult {
  status: 'completed' | 'canceled' | 'error'
  outputPath?: string
  encoderUsed?: VideoEncoderId
  fellBackToSoftware?: boolean
  totalFrames?: number
  width?: number
  height?: number
  fps?: 30 | 60
  durationMs?: number
  fileSizeBytes?: number
  error?: string
}

export interface ExportInitPayload {
  project: TourProject
  width: number
  height: number
  fps: 30 | 60
  totalFrames: number
}

export interface ExportSeekFramePayload {
  frameIndex: number
  timeSec: number
}

export interface ExportSeekAckPayload {
  frameIndex: number
  ok: boolean
  timedOut?: boolean
  error?: string
}
