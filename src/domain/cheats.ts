import type { CheatSnapshot } from './shared.ts'

export interface CheatState {
  mapRevealed: boolean
  fastBuild: boolean
  godMode: boolean
  ignoreSupply: boolean
  freeTech: boolean
  freeCast: boolean
  stayingAlive: boolean
}

export function createCheatState(): CheatState {
  return {
    mapRevealed: false,
    fastBuild: false,
    godMode: false,
    ignoreSupply: false,
    freeTech: false,
    freeCast: false,
    stayingAlive: false,
  }
}

export function snapshotCheats(state: Readonly<CheatState>): CheatSnapshot | undefined {
  const out: CheatSnapshot = {}
  let any = false
  if (state.mapRevealed) { out.mapRevealed = true; any = true }
  if (state.fastBuild) { out.fastBuild = true; any = true }
  if (state.godMode) { out.godMode = true; any = true }
  if (state.ignoreSupply) { out.ignoreSupply = true; any = true }
  if (state.freeTech) { out.freeTech = true; any = true }
  if (state.freeCast) { out.freeCast = true; any = true }
  if (state.stayingAlive) { out.stayingAlive = true; any = true }
  return any ? out : undefined
}
