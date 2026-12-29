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
  readonly sellItems?: readonly string[]
  readonly sellUnits?: readonly string[]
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

export type Wc3UgcAbilitySpec = {
  readonly rawcode: string
  readonly baseRawcode: string
  readonly name?: string
  readonly tip?: string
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
  readonly dataA?: number
  readonly dataB?: number
  readonly dataC?: number
  readonly spellList?: readonly string[]
  readonly summonUnit?: string
  readonly upgradeMap?: Readonly<Record<string, string>>
}

export type Wc3UgcPlacedUnit = {
  readonly rawcode: string
  readonly player: number
  readonly x: number
  readonly y: number
  readonly angleRad: number
  readonly creationNumber?: number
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

export type Wc3UgcPayload = {
  readonly mapName: string
  readonly mapDescription: string
  readonly author: string
  readonly transform: Wc3UgcCoordTransform
  readonly players: readonly Wc3UgcPlayerSlot[]
  readonly maxHeroLevel: number
  /** Official common.j + blizzard.j prelude source (deterministic JASS). */
  readonly blizzardJ: string
  /** Map's war3map.j / scripts\war3map.j source text (TRIGSTR_* already resolved). */
  readonly scriptJ: string
  /** Preplaced units from war3mapUnits.doo when present (empty on Widgetized maps). */
  readonly preplacedUnits: readonly Wc3UgcPlacedUnit[]
  readonly units: Readonly<Record<string, Wc3UgcUnitSpec>>
  readonly items: Readonly<Record<string, Wc3UgcItemSpec>>
  readonly abilities: Readonly<Record<string, Wc3UgcAbilitySpec>>
  /** Main-thread only embedded custom assets (.blp / .mdx), stripped before Worker transfer. */
  readonly assets?: Wc3UgcAssetMap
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
