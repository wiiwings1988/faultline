// PLACEHOLDER_SC2. Inspect currently seen non-WC3 actors/entities in a mixed
// match and derive the normal-death assets each seen variant will need.
import {D, isEnemyOfViewer} from '../../../domain/shared.ts'
import {fieldActorData} from '../sc2/hero-rigs.mjs'
import {HERO_RIGS} from '../../sc2/hero-rigs.generated.ts'
import {isSc2Kind} from '../../../units/sc2-terran.ts'
import {isWc3Kind} from '../../../units/wc3-catalog.ts'
import {SC2_MODEL_PACKS as BASE_SC2_MODEL_PACKS} from '../../sc2/manifest.ts'
import {SC2_CAMPAIGN_MODEL_PACKS} from '../../sc2/campaign-manifest.ts'
import {suitVersion} from '../marauder/rig.mjs'
import {remainsKey} from './cross-remains.mjs'
import {fieldKind} from './field.mjs'

const SC2_PACKS = {...BASE_SC2_MODEL_PACKS, ...SC2_CAMPAIGN_MODEL_PACKS, ...HERO_RIGS}
export const AUTHORED_GUARD_KEYS = new Set(['firebat', 'marine', 'scv', 'medic', 'reaper', 'ghost'])

const LOW_BACK = 'sc2:marauder:02d'
const IRON_GUARD = 'sc2:marauder:03'
const MISSILE_SUIT = 'sc2:marauder:04a'

function isResourceEntity(e) {
  const kind = e?.kind
  return !kind || Boolean(e.resource) || kind === 'sc2_mineral' || kind === 'sc2_geyser' || kind === 'ore'
}

export function resolveVisualTeam(entity, viewerFrame) {
  if (entity.team === 2 || entity.camp) return 2
  return isEnemyOfViewer(entity.team, viewerFrame) ? 1 : 0
}

export function suitVersionForTag(tag, entity) {
  if (tag === MISSILE_SUIT) return '04A'
  if (tag === IRON_GUARD) return '03'
  if (tag === LOW_BACK) return '02D'
  return tag?.startsWith('sc2:marauder:') ? suitVersion(entity) : null
}

export function normalDeathModelKeysForKind(kind,modelKey=kind) {
  const actorData = fieldActorData(kind,modelKey)
  const normal = actorData?.deaths?.Normal
  const raw = normal?.variationModelKeys?.length
    ? normal.variationModelKeys
    : (normal?.modelKey ? [normal.modelKey] : [])
  const out = []
  for (const mk of raw) {
    if (mk && SC2_PACKS[mk] && !out.includes(mk)) out.push(mk)
  }
  return out
}

export function hasSc2ModelPack(modelKey) {
  return Boolean(modelKey && SC2_PACKS[modelKey])
}

/**
 * Scan currently seen units on `ActorLayer` without mutating any actor or rule state.
 * Works dynamically for any SC2 unit/building roster placed or spawned in a Warcraft match.
 */
export function collectGuardLossTargets(actors, wantedTag) {
  const viewerFrame = actors?.viewerFrame
  const warcraftRules = Boolean(viewerFrame?.rules === 'warcraft')

  const seenEntities = []
  const seenIds = new Set()
  if (actors?.actors?.values) {
    for (const actor of actors.actors.values()) {
      const e = actor?.e
      if (!e || isResourceEntity(e) || isWc3Kind(e.kind) || fieldKind(e)) continue
      if (e.id != null) seenIds.add(e.id)
      seenEntities.push({entity: e, actor})
    }
  }
  if (Array.isArray(viewerFrame?.entities)) {
    for (const e of viewerFrame.entities) {
      if (!e || (e.id != null && seenIds.has(e.id))) continue
      if (isResourceEntity(e) || isWc3Kind(e.kind) || fieldKind(e)) continue
      seenEntities.push({entity: e, actor: null})
    }
  }

  const sc2Deaths = new Map()
  const sc2EmbeddedFallbacks = new Map()
  const nativeUnits = new Map()
  const corpseRemains = new Map()
  let needsRupture = false

  for (const {entity, actor} of seenEntities) {
    const kind = entity.kind
    if (!D[kind] && !isSc2Kind(kind) && !AUTHORED_GUARD_KEYS.has(kind)) continue
    const vTeam = resolveVisualTeam(entity, viewerFrame)
    const existing = actor?.modelTag
    const tag = existing && !existing.startsWith('pending:') ? existing : wantedTag(entity)
    const isStructure = Boolean(D[kind]?.building)

    if (tag.startsWith('sc2:')) {
      const suitVer = suitVersionForTag(tag, entity)
      const mirrorArmor = kind === 'sc2_marauder' && suitVer !== '04A' && Boolean(entity.mirrorArmor)
      const deathKeys = normalDeathModelKeysForKind(kind,tag.slice(4))
      if (deathKeys.length > 0) {
        for (const modelKey of deathKeys) {
          const variantKey = suitVer
            ? `sc2-suit:${modelKey}:${kind}:${suitVer}:${vTeam}:${mirrorArmor ? 1 : 0}`
            : mirrorArmor
              ? `sc2-plate:${modelKey}:${kind}:${vTeam}`
              : `sc2-death:${modelKey}:${kind}`
          if (!sc2Deaths.has(variantKey)) {
            sc2Deaths.set(variantKey, {
              variantKey,
              modelKey,
              kind,
              vTeam,
              suitVer,
              mirrorArmor,
              isStructure,
            })
          }
        }
      } else {
        const liveKey = suitVer ? 'marauder' : tag.slice(4)
        if (hasSc2ModelPack(liveKey)) {
          const variantKey = `sc2-live-fall:${liveKey}:${kind}`
          if (!sc2EmbeddedFallbacks.has(variantKey)) {
            sc2EmbeddedFallbacks.set(variantKey, {
              variantKey,
              modelKey: liveKey,
              kind,
              vTeam,
              isStructure,
            })
          }
        }
      }
    } else if (tag.startsWith('native:')) {
      const nativeKey = tag.slice(7)
      const flying = Boolean(entity.flying && nativeKey === 'reaper')
      const variantKey = `native:${nativeKey}:${vTeam}:${flying ? 1 : 0}`
      if (!nativeUnits.has(variantKey)) {
        nativeUnits.set(variantKey, {
          variantKey,
          nativeKey,
          kind,
          vTeam,
          flying,
          isStructure,
        })
      }
      needsRupture = true
    }

    if (warcraftRules && actors?.crossRemains) {
      const rKey = remainsKey(kind)
      if (rKey && hasSc2ModelPack(rKey)) {
        const variantKey = `cross-remains:${rKey}`
        if (!corpseRemains.has(variantKey)) {
          corpseRemains.set(variantKey, {variantKey, kind, modelKey: rKey})
        }
      }
    }
  }

  return {
    sc2Deaths: [...sc2Deaths.values()],
    sc2EmbeddedFallbacks: [...sc2EmbeddedFallbacks.values()],
    nativeUnits: [...nativeUnits.values()],
    corpseRemains: [...corpseRemains.values()],
    needsRupture,
  }
}
