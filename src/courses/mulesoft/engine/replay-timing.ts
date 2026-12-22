/** How long the flow canvas stays on each step of a replay. Pure, so the Node verifier can check it. */
import type { Step } from './runtime'

export const BASE_DWELL = 340, PER_MS = 0.5, MAX_DWELL = 2200

/** A step's own simulated time: its duration minus the durations of its direct children. `steps` is in start order. */
export function ownMs(steps: Step[], i: number): number {
  let ms = steps[i].ms
  for (let j = i + 1; j < steps.length && steps[j].depth > steps[i].depth; j++) if (steps[j].depth === steps[i].depth + 1) ms -= steps[j].ms
  return Math.max(0, ms)
}
export const dwellMs = (own: number, speed = 1) => Math.min(MAX_DWELL, BASE_DWELL + PER_MS * own) / speed
/** True while step `i` is still running at playback position `at`: the replay is on one of its children. */
export function stillRunning(steps: Step[], i: number, at: number): boolean {
  if (at <= i) return false
  for (let j = i + 1; j <= at; j++) if (steps[j].depth <= steps[i].depth) return false
  return true
}
