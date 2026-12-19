import { describe, expect, it } from 'vitest'
import { createEmptyProject } from '../constants/defaults'
import {
  applyProjectSnapshot,
  createProjectSnapshot,
  DEFAULT_MAX_UNDO_STEPS,
  popHistoryEntry,
  pushHistoryEntry,
  type HistoryEntry
} from './projectHistory'

describe('projectHistory', () => {
  it('enforces the 20-step maximum undo cap in LIFO order', () => {
    expect(DEFAULT_MAX_UNDO_STEPS).toBe(20)

    let project = createEmptyProject()
    let past: HistoryEntry[] = []

    for (let i = 1; i <= 25; i++) {
      past = pushHistoryEntry(
        past,
        {
          snapshot: createProjectSnapshot(project),
          label: `step-${i}`,
          timestampMs: i * 1000
        },
        DEFAULT_MAX_UNDO_STEPS
      )
      project = { ...project, name: `Project ${i}` }
    }

    expect(past).toHaveLength(20)
    expect(past[0].label).toBe('step-6')
    expect(past[past.length - 1].label).toBe('step-25')

    const popped = popHistoryEntry(past)
    expect(popped.entry?.label).toBe('step-25')
    expect(popped.remaining).toHaveLength(19)

    const restored = applyProjectSnapshot(project, popped.entry!.snapshot)
    expect(restored.name).toBe('Project 24')
  })

  it('coalesces rapid edits sharing a groupKey within 700ms while preserving pre-edit snapshot', () => {
    const project = createEmptyProject()
    const snapBeforeDrag = createProjectSnapshot({ ...project, name: 'Before Drag' })
    const snapMidDrag = createProjectSnapshot({ ...project, name: 'Mid Drag' })
    const snapAfterPause = createProjectSnapshot({ ...project, name: 'After Pause' })

    let past: HistoryEntry[] = []
    past = pushHistoryEntry(past, {
      snapshot: snapBeforeDrag,
      label: 'slider-1',
      groupKey: 'seg-speed:1',
      timestampMs: 1000
    })
    past = pushHistoryEntry(past, {
      snapshot: snapMidDrag,
      label: 'slider-2',
      groupKey: 'seg-speed:1',
      timestampMs: 1300
    })

    expect(past).toHaveLength(1)
    expect(past[0].snapshot.name).toBe('Before Drag')

    past = pushHistoryEntry(past, {
      snapshot: snapAfterPause,
      label: 'slider-3',
      groupKey: 'seg-speed:1',
      timestampMs: 2500
    })

    expect(past).toHaveLength(2)
    expect(past[1].snapshot.name).toBe('After Pause')
  })
})
