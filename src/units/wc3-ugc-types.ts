/**
 * Pure serializable contracts for Warcraft III UGC / RPG custom scenarios (.w3x).
 * Keeps match-scoped object overrides, JASS scripts, and embedded custom assets
 * completely isolated from static melee catalogs (D / WC3_UNIT_SPECS).
 */

export type Wc3UgcPlayerSlot = {
  /** Warcraft III 0-based player index (0..15). */
  readonly id: number
  /** Controller: 1 = User, 2 = Computer, 3 = Neutral, 4 = Rescuable. */
  readonly controller: number
  /** Race index from war3map.w3i / config(). */
  readonly race: number
  readonly name: string
  readonly startX: number
  readonly startY: number
  /** Force / alliance group index (0-based). */
  readonly force: number
  readonly alliedVictory?: boolean
}

export type Wc3UgcUnitSpec = {
  readonly rawcode: string
  /** Valid base Wc3Kind rawcode (4-char, e.g. 'Hamg', 'hfoo', 'ogru'). */
  readonly baseRawcode: string
  readonly name?: string
  readonly properName?: string
  readonly modelPath?: string
  readonly iconPath?: string
  readonly hp?: number
  readonly hpRegen?: number
  readonly mana?: number
  readonly manaInitial?: number
  readonly armor?: number
  readonly speed?: number
  readonly scale?: number
  readonly sight?: number
  readonly goldCost?: number
  readonly lumberCost?: number
  readonly foodCost?: number
  readonly buildTime?: number
  readonly bountyBase?: number
  readonly bountyDice?: number
  readonly bountySides?: number
  readonly lumberBounty?: number
  readonly attackBase?: number
  readonly attackDice?: number
  readonly attackSides?: number
  readonly attackRange?: number
  readonly attackCooldown?: number
  readonly primaryAttr?: 'STR' | 'AGI' | 'INT'
  readonly str?: number
  readonly agi?: number
  readonly int?: number
  readonly strPlus?: number
  readonly agiPlus?: number
  readonly intPlus?: number
  readonly abilities?: readonly string[]
  readonly heroAbilities?: readonly string[]
  readonly buildUnits?: readonly string[]
  readonly trainUnits?: readonly string[]
  readonly upgradeUnits?: readonly string[]
  readonly researches?: readonly string[]
  readonly requirements?: readonly string[]
  readonly sellItems?: readonly string[]
  readonly sellUnits?: readonly string[]
  readonly tip?: string
  readonly uberTip?: string
  readonly moveType?: string
  readonly attacksEnabled?: number
  readonly vertexColor?: readonly [number, number, number]
  readonly pointValue?: number
  readonly level?: number
  readonly isHero?: boolean
  readonly isBuilding?: boolean
  readonly invulnerable?: boolean
  readonly locust?: boolean
}

export type Wc3UgcItemSpec = {
  readonly rawcode: string
  readonly baseRawcode: string
  readonly name?: string
  readonly description?: string
  readonly iconPath?: string
  readonly modelPath?: string
  readonly goldCost?: number
  readonly lumberCost?: number
  readonly charges?: number
  readonly level?: number
  readonly itemClass?: string
  readonly abilities?: readonly string[]
  readonly powerup?: boolean
  readonly usable?: boolean
  readonly perishable?: boolean
  readonly attackBonus?: number
  readonly armorBonus?: number
  readonly hpBonus?: number
  readonly manaBonus?: number
  readonly strBonus?: number
  readonly agiBonus?: number
  readonly intBonus?: number
  readonly hpRegenBonus?: number
  readonly critChance?: number
  readonly critMult?: number
}

export type Wc3UgcAbilityLevelSpec = {
  readonly tip?: string
  readonly unTip?: string
  readonly uberTip?: string
  readonly manaCost?: number
  readonly cooldownSec?: number
  readonly castRange?: number
  readonly area?: number
  readonly durationSec?: number
  readonly heroDurationSec?: number
  readonly dataA?: number
  readonly dataB?: number
  readonly dataC?: number
  readonly dataD?: number
  readonly dataE?: number
  readonly dataF?: number
  readonly buffId?: string
  readonly summonUnit?: string
  readonly morphUnit?: string
}

export type Wc3UgcAbilitySpec = {
  readonly rawcode: string
  readonly baseRawcode: string
  readonly name?: string
  readonly tip?: string
  readonly unTip?: string
  readonly uberTip?: string
  readonly iconPath?: string
  readonly hotkey?: string
  readonly hero?: boolean
  readonly item?: boolean
  readonly levels?: number
  readonly reqLevel?: number
  readonly manaCost?: number
  readonly cooldownSec?: number
  readonly castRange?: number
  readonly area?: number
  readonly durationSec?: number
  readonly heroDurationSec?: number
  readonly buffId?: string
  readonly dataA?: number
  readonly dataB?: number
  readonly dataC?: number
  readonly dataD?: number
  readonly dataE?: number
  readonly dataF?: number
  readonly spellList?: readonly string[]
  readonly summonUnit?: string
  readonly morphUnit?: string
  readonly upgradeMap?: Readonly<Record<string, string>>
  readonly levelData?: Readonly<Record<number, Wc3UgcAbilityLevelSpec>>
}

export type Wc3UgcBuffSpec = {
  readonly rawcode: string
  readonly baseRawcode: string
  readonly name?: string
  readonly tip?: string
  readonly iconPath?: string
  readonly effectPath?: string
}

export type Wc3UgcUpgradeSpec = {
  readonly rawcode: string
  readonly baseRawcode: string
  readonly name?: string
  readonly tip?: string
  readonly uberTip?: string
  readonly iconPath?: string
  readonly maxLevel?: number
  readonly goldBase?: number
  readonly goldInc?: number
  readonly lumberBase?: number
  readonly lumberInc?: number
  readonly timeBase?: number
  readonly timeInc?: number
  readonly requirements?: readonly string[]
}

export type Wc3UgcDestructableSpec = {
  readonly rawcode: string
  readonly baseRawcode: string
  readonly name?: string
  readonly modelPath?: string
  readonly hp?: number
  readonly isTree?: boolean
  readonly walkable?: boolean
}

export type Wc3UgcPlacedUnit = {
  readonly rawcode: string
  readonly player: number
  readonly x: number
  readonly y: number
  readonly angleRad: number
  readonly creationNumber?: number
  readonly waygateRectIndex?: number
}

export type Wc3UgcPlacedDestructable = {
  readonly rawcode: string
  readonly x: number
  readonly y: number
  readonly angleRad: number
  readonly lifePct: number
  readonly creationNumber?: number
  readonly isTree?: boolean
}

export type Wc3UgcAssetMap = Readonly<Record<string, Uint8Array>>

export type Wc3UgcCoordTransform = {
  /** WC3 terrain origin X from war3map.w3e (lower-left in WC3 units). */
  readonly ox: number
  /** WC3 terrain origin Y from war3map.w3e (lower-left in WC3 units). */
  readonly oy: number
  /** Faultline nav grid columns. */
  readonly columns: number
  /** Faultline nav grid rows. */
  readonly rows: number
}

export type Wc3UgcTerrainGrid = {
  readonly pointCols: number
  readonly pointRows: number
  readonly palette: readonly string[]
  readonly tiles: Uint8Array
}

export type Wc3UgcSavedGameCache = {
  readonly ints: Readonly<Record<string, number>>
  readonly reals: Readonly<Record<string, number>>
  readonly bools: Readonly<Record<string, boolean>>
  readonly strings: Readonly<Record<string, string>>
}

export type Wc3UgcPayload = {
  readonly mapName: string
  readonly mapDescription: string
  readonly author: string
  readonly transform: Wc3UgcCoordTransform
  readonly terrainGrid?: Wc3UgcTerrainGrid
  readonly players: readonly Wc3UgcPlayerSlot[]
  readonly maxHeroLevel: number
  /** Official common.j + blizzard.j prelude source (deterministic JASS). */
  readonly blizzardJ: string
  /** Map's war3map.j / scripts\war3map.j source text (TRIGSTR_* already resolved). */
  readonly scriptJ: string
  /** Preplaced units from war3mapUnits.doo when present (empty on Widgetized maps). */
  readonly preplacedUnits: readonly Wc3UgcPlacedUnit[]
  /** Preplaced destructables from war3map.doo when present. */
  readonly preplacedDestructables?: readonly Wc3UgcPlacedDestructable[]
  readonly units: Readonly<Record<string, Wc3UgcUnitSpec>>
  readonly items: Readonly<Record<string, Wc3UgcItemSpec>>
  readonly abilities: Readonly<Record<string, Wc3UgcAbilitySpec>>
  readonly buffs?: Readonly<Record<string, Wc3UgcBuffSpec>>
  readonly upgrades?: Readonly<Record<string, Wc3UgcUpgradeSpec>>
  readonly destructables?: Readonly<Record<string, Wc3UgcDestructableSpec>>
  /** Main-thread only embedded custom assets (.blp / .mdx), stripped before Worker transfer. */
  readonly assets?: Wc3UgcAssetMap
  readonly savedGameCaches?: Readonly<Record<string, Wc3UgcSavedGameCache>>
  readonly savedPreloadFiles?: Readonly<Record<string, string>>
}

export type Wc3UgcDialogButtonView = {
  readonly id: number
  readonly label: string
  readonly hotkey?: number
}

export type Wc3UgcDialogView = {
  readonly id: number
  readonly title: string
  readonly buttons: readonly Wc3UgcDialogButtonView[]
}

export type Wc3UgcBoardCellView = {
  readonly text: string
  readonly color?: string
  readonly icon?: string
}

export type Wc3UgcBoardView = {
  readonly title: string
  readonly minimized?: boolean
  readonly rows: readonly (readonly Wc3UgcBoardCellView[])[]
}
