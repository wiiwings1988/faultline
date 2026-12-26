// PLACEHOLDER_SC2: Shared host contract for transpiled StarCraft II Galaxy mission scripts.

export type GalaxyTriggerHandler = (
  testConds: boolean,
  runActions: boolean,
) => Generator<unknown, unknown, unknown>

export interface GalaxyRuntimeHost {
  readonly C: Record<string, any>
  readonly fn: Record<string, (...args: any[]) => any>
  readonly gen: Record<string, (...args: any[]) => Generator<unknown, any, unknown>>
  eq(a: unknown, b: unknown): boolean
  registerHandlers(handlers: Record<string, GalaxyTriggerHandler>): void
  TriggerExecuteWait(trig: unknown, testConds?: boolean, wait?: boolean): Generator<unknown, any, unknown>
}

export interface GalaxyMissionModule {
  readonly id: string
  mount(rt: GalaxyRuntimeHost): {
    initMap(): void
  }
}
