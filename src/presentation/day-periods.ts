import {DAY_PHASE_PRESETS, type DayCycleState, type DaytimePreset} from '../domain/shared.ts'

// Labels and breakpoints are presentation-only. GM selects a representative
// instant in each period; the simulation still owns night sight and sleep.
function period(id: DaytimePreset, name: string, icon: string, start: number) {
  return {id, name, icon, start, sample: DAY_PHASE_PRESETS[id]}
}

export const dayPeriods = [
  period('dawn', '黎明', 'dawn', 4 * 60 + 30),
  period('morning', '清晨', 'sunrise', 6 * 60 + 30),
  period('day', '白昼', 'daylight', 8 * 60 + 30),
  period('dusk', '黄昏', 'sunset', 16 * 60),
  period('nightfall', '入夜', 'nightfall', 18 * 60),
  period('night', '深夜', 'moonlight', 20 * 60 + 30),
] as const

export function periodAt(cycle: DayCycleState, moonstone: boolean) {
  const minute = cycle.hour * 60 + cycle.minute
  const last = dayPeriods.length - 1
  if (!moonstone) {
    for (let i = last; i >= 0; i--) {
      if (minute >= dayPeriods[i].start) return dayPeriods[i]
    }
  }
  return dayPeriods[last]
}
