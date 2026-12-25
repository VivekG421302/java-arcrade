// Module-level singletons, one simulator + tracker per stage. They outlive route changes, so a learner can wander to another course
// and come back to the exact terminal, files and lab step they left. All state lives in localStorage; nothing leaves the browser.
import { createContext, useContext, useSyncExternalStore } from 'react'
import { PLAYGROUND_STAGE1, STAGE_1 } from './data/stage1'
import { PLAYGROUND_STAGE2, STAGE_2 } from './data/stage2'
import { PLAYGROUND_STAGE3, STAGE_3 } from './data/stage3'
import { PLAYGROUND_STAGE4, STAGE_4 } from './data/stage4'
import { PLAYGROUND_STAGE5, STAGE_5 } from './data/stage5'
import { PLAYGROUND_STAGE6, STAGE_6 } from './data/stage6'
import { PLAYGROUND_STAGE7, STAGE_7 } from './data/stage7'
import { PLAYGROUND_STAGE8, STAGE_8 } from './data/stage8'
import { withDrills } from './data/drills'
import { Simulator, type SimOptions } from './engine/session'
import { sqlBridge } from './engine/shellTypes'
import { enterStage2 } from './engine/stage2world'
import { enterStage3 } from './engine/stage3world'
import { enterStage4 } from './engine/stage4world'
import { enterStage5 } from './engine/stage5world'
import { enterStage6 } from './engine/stage6world'
import { enterStage7 } from './engine/stage7world'
import { enterStage8 } from './engine/stage8world'
import { Tracker } from './engine/tracker'
import type { CourseStage, PlaygroundSpec } from './types'

export interface StageDef { stage: CourseStage; spec: PlaygroundSpec; options: SimOptions }

/** Add a stage here (and flip `live` in data/catalog.ts) to ship it. Stage 1 keeps its original storage keys. */
export const STAGES: Record<number, StageDef> = {
  1: { stage: withDrills(STAGE_1), spec: PLAYGROUND_STAGE1, options: { stage: 1 } },
  2: { stage: withDrills(STAGE_2), spec: PLAYGROUND_STAGE2, options: { stage: 2, key: 'devops:v1:sim:stage-2', init: enterStage2 } },
  3: { stage: STAGE_3, spec: PLAYGROUND_STAGE3, options: { stage: 3, key: 'devops:v1:sim:stage-3', init: enterStage3 } },
  4: { stage: withDrills(STAGE_4), spec: PLAYGROUND_STAGE4, options: { stage: 4, key: 'devops:v1:sim:stage-4', init: enterStage4 } },
  5: { stage: STAGE_5, spec: PLAYGROUND_STAGE5, options: { stage: 5, key: 'devops:v1:sim:stage-5', init: enterStage5 } },
  6: { stage: STAGE_6, spec: PLAYGROUND_STAGE6, options: { stage: 6, key: 'devops:v1:sim:stage-6', init: enterStage6 } },
  7: { stage: STAGE_7, spec: PLAYGROUND_STAGE7, options: { stage: 7, key: 'devops:v1:sim:stage-7', init: enterStage7 } },
  8: { stage: STAGE_8, spec: PLAYGROUND_STAGE8, options: { stage: 8, key: 'devops:v1:sim:stage-8', init: enterStage8 } },
}

interface Runtime { sim: Simulator; tracker: Tracker }
const runtimes = new Map<number, Runtime>()
let bridged = false

export function runtime(n = 1): Runtime {
  let rt = runtimes.get(n)
  if (!rt) {
    if (!bridged) {
      bridged = true
      // `psql -c "SELECT ..."` reuses the app's in-browser PostgreSQL (PGlite worker) instead of a second SQL engine.
      sqlBridge.run = async (sql) => {
        try {
          const { runSql } = await import('../../lib/sqlRunner')
          const r = await runSql(sql)
          return { stdout: r.stdout, stderr: r.stderr }
        } catch (e) { return { stdout: '', stderr: `ERROR:  ${(e as Error).message}` } }
      }
    }
    const def = STAGES[n]
    const sim = new Simulator(def.spec, def.options)
    rt = { sim, tracker: new Tracker(def.stage, sim) }
    runtimes.set(n, rt)
  }
  return rt
}

/** Which stage the surrounding page is showing (set by StagePage). */
export const StageCtx = createContext<number>(1)
export const useStageNo = () => useContext(StageCtx)
export const useStageDef = (n?: number): StageDef => STAGES[n ?? useContext(StageCtx)]

export function useSim(n?: number): Simulator {
  const ctx = useContext(StageCtx)
  const { sim } = runtime(n ?? ctx)
  useSyncExternalStore(sim.subscribe, sim.getVersion)
  return sim
}

export function useTracker(n?: number): Tracker {
  const ctx = useContext(StageCtx)
  const { sim, tracker } = runtime(n ?? ctx)
  useSyncExternalStore(sim.subscribe, sim.getVersion)
  useSyncExternalStore(tracker.subscribe, tracker.getVersion)
  return tracker
}

export const resetAllDevops = () => { for (const n of Object.keys(STAGES).map(Number)) { const { sim, tracker } = runtime(n); tracker.resetProgress(); sim.reset() } }
