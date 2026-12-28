export type Sc2Attribute =
  | 'Light' | 'Armored' | 'Biological' | 'Mechanical' | 'Psionic' | 'Massive' | 'Structure' | 'Heroic' | 'Summoned'

export type Sc2TargetLayer = 'ground' | 'air' | 'both'

export interface Sc2SplashRing {
  readonly radius: number // world units
  readonly fraction: number
}

export interface Sc2WeaponSpec {
  readonly id: string
  readonly name: string
  readonly damage: number
  readonly attacks: number
  readonly range: number // world units (edge-to-edge or center-to-edge)
  readonly minRange?: number
  readonly cd: number // Faster real seconds
  readonly target: Sc2TargetLayer
  readonly bonus?: Partial<Record<Sc2Attribute, number>>
  readonly upgradeGroup: 'infantry' | 'vehicle' | 'ship' | 'none'
  readonly upgradePerLevel?: number
  readonly splash?: readonly Sc2SplashRing[]
  readonly lineSplashWidth?: number
  readonly coneSplashAngle?: number
  readonly fireWhileMoving?: boolean
  readonly slows?: boolean
}
