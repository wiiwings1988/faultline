import * as T from 'three'
import {Sc2WorkerEffects} from './sc2-worker-effects.mjs'
import {queuePkbCancel,ownsPkbCasualty} from './wc3-effects/pkb-casualties.mjs'
import {Wc3WorkerEffects} from './wc3-worker-effects.mjs'
import {skinForRoster} from '../roster.ts'
import {suitVersion} from '../models/marauder/rig.mjs'
import {ANVIL} from '../../units/anvil.ts'
import {D, HZ, isEnemyOfViewer} from '../../domain/shared.ts'
import {isSc2Kind, sc2ModelKeyForEntity} from '../../units/sc2-terran.ts'
import {sc2AttackActorForWeapon} from '../../units/sc2-gamedata.generated.ts'
import {isBiologicalKind} from '../sc2/vfx-runtime.mjs'
import {RecoveryAura} from '../models/medic/recovery.mjs'
import {IndustrialFactory} from '../models/industrial/index.mjs'
import {Sc2ModelFactory, sc2ChassisHeading, sc2MorphModelKeyForTarget} from '../models/sc2/index.mjs'
import {heroFormKey, campaignScale} from '../models/sc2/hero-rigs.mjs'
import {Wc3ModelFactory, fieldKind} from '../models/wc3/field.mjs'
import {syncVisibleCorpses, wcDeathStyle, wcImpactStyle} from '../models/wc3/casualty.mjs'
import {contactSound,contactStyle,impactSurface} from '../models/wc3/surface.mjs'
import {landingCues} from '../models/wc3/weapon-cues.ts'
import {wc3WeaponPack} from '../models/wc3/assets.ts'
import {prepareSites} from '../models/wc3/site-warmup.mjs'
import {GuardLossWarmup} from '../models/wc3/guard-loss-warmup.mjs'
import {HeroWarmup} from '../models/wc3/hero-warmup.mjs'
import {prepareHalls} from '../models/wc3/hall-warmup.mjs'
import {CrossRemains} from '../models/wc3/cross-remains.mjs'
import {isWc3Kind, WC3_UNIT_SPECS} from '../../units/wc3-catalog.ts'
import {MineRoots} from '../models/wc3/roots.mjs'
import {FieldInsignia} from '../models/wc3/insignia.mjs'
import {SC_HERO_ALL_SPECS} from '../../units/sc-hero-catalog.ts'
import {WarcraftEffects,hasCampaignStatus} from './wc3-effects/index.mjs'
import {HarvestForest} from './harvest-forest.mjs'
import {awaitPendingLocalHdPacks, upgradeHumanEnamelMaps} from '../sc2/shared-textures.ts'
import {VolumeAsset} from '../effects/volume-asset.mjs'
import {Casualty} from '../effects/casualty.mjs'
import {Remains} from '../effects/remains.mjs'
import {Rupture} from '../effects/rupture.mjs'
import {Impacts} from '../effects/impacts.mjs'
import {MirrorErosion} from '../effects/mirror-erosion.mjs'
import {profiles, response} from '../effects/responses.mjs'
import {readSoles} from './foot-contacts.mjs'
import {RENDER_ORDER} from '../render-order.mjs'
import {SelectionRingKit, applyTacticalGroundDepthBias} from './selection-rings.mjs'
import {safeCompile, safeInitTexture} from './renderer.mjs'
import {getGraphicsQualityProfile} from '../quality.ts'

export const FLY_ELEVATION = 62

const EMPTY_MAP = new Map()
const heading = (e, def = D[e.kind]) => fieldKind(e) && def?.building && !e.uprooted ? -Math.PI / 4 : sc2ChassisHeading(e)
const LOW_BACK = 'sc2:marauder:02d'
const IRON_GUARD = 'sc2:marauder:03'
const MISSILE_SUIT = 'sc2:marauder:04a'
const isSuit = tag => tag === LOW_BACK || tag === IRON_GUARD || tag === MISSILE_SUIT

function fitFootprint(mesh, base, heightAt) {
  const p = mesh.geometry.attributes.position, r = mesh.scale.x
  for (let i = 0; i < p.count; i++) {
    const y = heightAt(base.x + p.getX(i) * r, base.z + p.getZ(i) * r)
    p.setY(i, (y - base.y) / r)
  }
  p.needsUpdate = true
  if (!mesh.geometry.userData.staticSphere) {
    mesh.geometry.boundingSphere = new T.Sphere(new T.Vector3(0, 0, 0), 3.5)
    mesh.geometry.userData.staticSphere = true
  }
}

const ALL_AUTHORED_KEYS = ['firebat', 'marine', 'scv', 'medic', 'reaper', 'ghost']

function createPendingBody() {
  return {
    root: new T.Group(),
    contactDecal: false,
    pending: true,
    update() {},
    dispose() {},
  }
}

const scWorkers=new Set(['sc2_scv','sc2_mule','sc2_drone','sc2_probe'])
const scFaction=race=>race==='terran'||race==='zerg'||race==='protoss'

export class ActorLayer {
  industrial = new IndustrialFactory()
  #volume = null
  #volumePromise = null
  get volume() {
    return (this.#volume ??= new VolumeAsset(64))
  }
  #ensureVolumeAsync() {
    if (this.#volume) return Promise.resolve(this.#volume)
    this.#volumePromise ??= VolumeAsset.createAsync(64).then(v => {
      if (this.disposed) { v.dispose(); return null }
      if (!this.#volume) this.#volume = v
      else v.dispose()
      return this.#volume
    }).catch(() => null)
    return this.#volumePromise
  }
  firebat = null
  marine = null
  scv = null
  medic = null
  reaper = null
  ghost = null
  #authoredJobs = new Map()
  #authoredListeners = new Map()
  #authoredAbilityQueue = []
  #authoredDeathQueue = ['industrial']
  #pinnedAbilityObjects = []
  #pinnedAuthoredRemains = []
  #pinnedRupture = null
  #recoveryPool = []
  #shadowGeoPool = new Map()
  #volumePrewarmed = false
  #compilingAuthoredAbility = false
  #compilingAuthoredDeath = false
  #passengers = new Set()
  #occupied = new Map()
  #firstContacts = new Map()
  #patientPoint = new T.Vector3()
  #splatterPoint = new T.Vector3()
  #aliveIds = new Set()
  #lethalIds = new Set()
  #shownIds = new Set()
  #pendingSc2Loads = new Set()
  #forestHighlightDirty = true
  #lastForestRev = -1
  #lastForestHoverId = undefined
  #lastForestSelection = []
  #animatedAllActors = false
  #actorSequence = 0
  #podEntities = []
  #healingMedics = []
  #visibleRingActors = []
  #morphChangedActors = []
  #auraActors = []
  sc2
  skinMode = 'custom'
  #skinRevision = 0
  upgrades = new Set()
  actors = new Map()
  fallen = new Map()
  ventTail = 0
  rings = new SelectionRingKit()

  constructor(scene, windAt, surfaceHeightAt, chunkLoader, crispVfx = null, sharedVolume = null) {
    if (sharedVolume) this.#volume = sharedVolume
    this.scene = scene
    this.crispVfx = crispVfx
    this.surfaceHeightAt = surfaceHeightAt
    this.chunkLoader = chunkLoader
    this.authored = []
    this.wc3 = new Wc3ModelFactory(chunkLoader)
    this.wcEffects = new WarcraftEffects(scene,surfaceHeightAt,crispVfx,chunkLoader,this.actors)
    this.wcEffects.heroArt.pkb.fallen=this.fallen
    this.wc3.setBladeSweep((id,tracks,time,tone,meta)=>this.wcEffects.bladeSweep(id,tracks,time,tone,meta))
    this.sc2 = new Sc2ModelFactory(chunkLoader, surfaceHeightAt, this.wc3)
    this.wcEffects.campaignArt=(id,start,end,time,options)=>
      this.sc2.vfx.emitAbilityArt?.(this.scene,id,start,end,time,options)
    this.workerFx = new Sc2WorkerEffects(scene,chunkLoader,surfaceHeightAt)
    this.wcWorkerFx = new Wc3WorkerEffects(scene,chunkLoader)
    this.crossRemains = new CrossRemains(scene,this.sc2,surfaceHeightAt)
    this.forest = new HarvestForest(scene, surfaceHeightAt)
    this.mineRoots = new MineRoots(scene,surfaceHeightAt)
    this.sc2.vfx.setCrispVfx(crispVfx)
    this.impacts = new Impacts(scene, surfaceHeightAt)
    this.erosion = new MirrorErosion()
    this.windAt = (x, z) => windAt?.(x, z, this.time)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const ctx = canvas.getContext('2d')
    const shadow = ctx.createRadialGradient(32, 32, 4, 32, 32, 32)
    shadow.addColorStop(0, '#0a1321b8')
    shadow.addColorStop(.62, '#0a132157')
    shadow.addColorStop(1, '#0a132100')
    ctx.fillStyle = shadow
    ctx.fillRect(0, 0, 64, 64)
    this.contact = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
    this.shade = applyTacticalGroundDepthBias(
      new T.MeshBasicMaterial({map: new T.CanvasTexture(canvas), transparent: true, depthWrite: false}),
      2.2,
    )
  }

  onAuthoredReady(key, callback) {
    if (this[key]) {
      callback(this[key])
      return
    }
    const list = this.#authoredListeners.get(key) ?? []
    list.push(callback)
    this.#authoredListeners.set(key, list)
  }

  ensureAuthored(key) {
    if (key === 'marine' && this.marine && this.actors.size === 0 && this.fallen.size === 0) {
      const wantLow = Boolean(getGraphicsQualityProfile().marineLowLod)
      if (this.marine.loadedLowLod !== wantLow) {
        const idx = this.authored.indexOf(this.marine)
        if (idx >= 0) this.authored.splice(idx, 1)
        this.marine.dispose()
        this.marine = null
        this.#authoredJobs.delete('marine')
      }
    }
    if (this[key]) return Promise.resolve(this[key])
    const hit = this.#authoredJobs.get(key)
    if (hit) return hit
    const job = (async () => {
      let factory
      if (key === 'firebat') {
        const mod = await import('../models/firebat/index.mjs')
        factory = new mod.FirebatFactory(this.volume)
      } else if (key === 'marine') {
        const mod = await import('../models/marine/index.mjs')
        factory = new mod.MarineFactory()
      } else if (key === 'scv') {
        const mod = await import('../models/scv/index.mjs')
        factory = new mod.ScvFactory()
      } else if (key === 'medic') {
        const mod = await import('../models/medic/index.mjs')
        factory = new mod.MedicFactory()
      } else if (key === 'ghost') {
        const mod = await import('../models/ghost/index.mjs')
        factory = new mod.GhostFactory()
      } else if (key === 'reaper') {
        const mod = await import('../models/reaper/index.mjs')
        factory = new mod.ReaperFactory(this.volume, this.surfaceHeightAt)
      } else {
        return null
      }
      await factory.load()
      if (this.disposed) {
        factory.dispose()
        return null
      }
      this[key] = factory
      this.authored.push(factory)
      if (key === 'firebat' || key === 'medic' || key === 'marine' || key === 'reaper') {
        this.#authoredAbilityQueue.push({key, team: 0})
        // Enemy clothing uses a separate paint graph. Warm it in another
        // idle slice so entering vision doesn't build the whole squad.
        this.#authoredAbilityQueue.push({key, team: 1})
      }
      this.#authoredDeathQueue.push(key)
      if (key === 'firebat' || key === 'medic' || key === 'scv' || key === 'reaper') {
        upgradeHumanEnamelMaps(factory.maps ?? factory.asset?.maps, this.chunkLoader, () => {
          this.#skinRevision++
        })
      }
      this.#skinRevision++
      const listeners = this.#authoredListeners.get(key)
      if (listeners) {
        this.#authoredListeners.delete(key)
        for (const fn of listeners) fn(factory)
      }
      return factory
    })().catch(err => {
      this.#authoredJobs.delete(key)
      throw err
    })
    this.#authoredJobs.set(key, job)
    return job
  }

  async load(authoredKeys = ALL_AUTHORED_KEYS, races = undefined, sc2ModelKeys = undefined, rosterMode = 'sc2') {
    await Promise.all([
      this.sc2.preloadBuildRigs(races),
      this.sc2.preloadModels(sc2ModelKeys),
      sc2ModelKeys?.includes('marauder') && (rosterMode === 'custom' || this.skinMode === 'custom') &&
        this.sc2.loadMarauderField(rosterMode === 'custom' ? '04A' : '02D'),
      ...authoredKeys.map(key => this.ensureAuthored(key)),
    ])
  }

  async awaitLivePendingLoads() {
    await this.forest.loading
    await this.wc3.awaitLivePendingLoads()
    await Promise.allSettled([...this.#authoredJobs.values()])
    await this.sc2?.awaitLivePendingLoads?.()
  }

  async awaitPendingLoads() {
    await this.forest.loading
    await this.wc3.awaitLivePendingLoads()
    await Promise.allSettled([...this.#authoredJobs.values()])
    await this.sc2?.awaitPendingLoads?.()
    await awaitPendingLocalHdPacks()
  }

  hasPendingLiveGpuPrewarm() {
    return Boolean(this.sc2?.hasPendingLiveGpuPrewarm?.())
  }

  hasPendingGpuPrewarm() {
    return Boolean(
      !this.#volumePrewarmed ||
      this.#compilingAuthoredAbility ||
      this.#authoredAbilityQueue.length > 0 ||
      this.#compilingAuthoredDeath ||
      this.#authoredDeathQueue.length > 0 ||
      this.sc2?.hasPendingGpuPrewarm?.()
    )
  }
  [Symbol.iterator]() { return this.actors.values() }

  get revision() { return (this.sc2?.revision ?? 0) + this.wc3.revision + this.forest.revision + this.#skinRevision }

  setSkinMode(mode) {
    if ((mode !== 'custom' && mode !== 'sc2') || this.skinMode === mode) return
    this.skinMode = mode
    this.#skinRevision++
    for (const a of this.actors.values()) this.#refreshBodyIfChanged(a, a.e)
  }

  #wantedTag(e) {
    const wc = fieldKind(e)
    if (wc) return 'wc3:' + wc
    const skin = skinForRoster(e.rosterMode, this.viewerFrame?.rosterMode, this.skinMode)
    if (e.kind === 'sc2_ghost' && (e.ghostKit || skin === 'custom')) return 'native:ghost'
    if (e.kind === 'medic') return 'native:medic'
    if (e.podOpen != null) return MISSILE_SUIT
    if (e.anvil) return IRON_GUARD
    if (e.kind === 'sc2_marauder' && skin === 'custom') return LOW_BACK
    const morphKey = e.morphTarget ? sc2MorphModelKeyForTarget(e.morphTarget) : null
    const sc2Key = heroFormKey(e) ?? morphKey ?? sc2ModelKeyForEntity(e.kind, skin)
    if (sc2Key) return 'sc2:' + sc2Key
    if (e.kind === 'sc2_reaper') return 'native:reaper'
    if (e.kind === 'sc2_scv') return 'native:scv'
    if (e.kind === 'firebat' || e.kind === 'sc2_firebat') return 'native:firebat'
    if (e.kind === 'marine' || e.kind === 'sc2_marine') return 'native:marine'
    return 'native:' + e.kind
  }

  #visualTeam(e) {
    if (e.team === 2 || e.camp) return 2
    return isEnemyOfViewer(e.team, this.viewerFrame) ? 1 : 0
  }

  #createBody(e) {
    const skin = skinForRoster(e.rosterMode, this.viewerFrame?.rosterMode, this.skinMode)
    const vTeam = this.#visualTeam(e)
    const wc = fieldKind(e)
    if (wc) return {tag: 'wc3:' + wc + (e.ugcModel ? ':' + e.ugcModel : ''), body: this.heroWarmup?.take(wc,vTeam,e) ?? this.wc3.create(wc, vTeam, e), soleKind: wc}
    if (e.kind === 'sc2_ghost' && this.#wantedTag(e) === 'native:ghost') {
      if (!this.ghost) {
        void this.ensureAuthored('ghost')
        return {tag: 'pending:ghost', body: createPendingBody(), soleKind: 'ghost'}
      }
      return {tag: 'native:ghost', body: this.ghost.create(vTeam), soleKind: 'ghost'}
    }
    if (e.kind === 'medic') {
      if (!this.medic) {
        void this.ensureAuthored('medic')
        return {tag: 'pending:medic', body: createPendingBody(), soleKind: 'medic'}
      }
      return {tag: 'native:medic', body: this.medic.create(vTeam), soleKind: 'medic'}
    }
    const morphKey = e.morphTarget ? sc2MorphModelKeyForTarget(e.morphTarget) : null
    const sc2Key = heroFormKey(e) ?? morphKey ?? sc2ModelKeyForEntity(e.kind, skin)
    if (sc2Key) {
      const lowBack = e.kind === 'sc2_marauder' && (e.podOpen != null || e.anvil || skin === 'custom')
      return {tag: lowBack ? this.#wantedTag(e) : 'sc2:' + sc2Key,
        body: this.sc2.create(sc2Key, e.kind, vTeam, e.id, e, lowBack), soleKind: e.kind}
    }
    if (e.kind === 'sc2_reaper') {
      if (!this.reaper) {
        void this.ensureAuthored('reaper')
        return {tag: 'pending:reaper', body: createPendingBody(), soleKind: 'reaper'}
      }
      return {tag: 'native:reaper', body: this.reaper.create(vTeam), soleKind: 'reaper'}
    }
    if (e.kind === 'sc2_scv') {
      if (!this.scv) {
        void this.ensureAuthored('scv')
        return {tag: 'pending:scv', body: createPendingBody(), soleKind: 'scv'}
      }
      return {tag: 'native:scv', body: this.scv.create(vTeam), soleKind: 'scv'}
    }
    if (e.kind === 'firebat' || e.kind === 'sc2_firebat') {
      if (!this.firebat) {
        void this.ensureAuthored('firebat')
        return {tag: 'pending:firebat', body: createPendingBody(), soleKind: 'firebat'}
      }
      return {tag: 'native:firebat', body: this.firebat.create('firebat', vTeam), soleKind: 'firebat'}
    }
    if (e.kind === 'marine' || e.kind === 'sc2_marine') {
      if (!this.marine) {
        void this.ensureAuthored('marine')
        return {tag: 'pending:marine', body: createPendingBody(), soleKind: 'marine'}
      }
      return {tag: 'native:marine', body: this.marine.create('marine', vTeam), soleKind: 'marine'}
    }
    return {tag: 'native:' + e.kind, body: this.industrial.create(e.kind, vTeam), soleKind: e.kind}
  }

  add(e) {
    const {tag, body, soleKind} = this.#createBody(e)
    const def = D[e.kind]
    const relief = !!this.groundHeightAt
    const base = new T.Group()
    base.add(body.root)
    let shadow
    let shadowSteps = 0
    if (body.contactDecal !== false) {
      shadowSteps = Math.ceil(def.r / 4)
      let geo = this.contact
      if (relief) {
        const bucket = this.#shadowGeoPool.get(shadowSteps)
        geo = bucket?.length ? bucket.pop() : new T.PlaneGeometry(2, 2, shadowSteps, shadowSteps).rotateX(-Math.PI / 2)
      }
      shadow = new T.Mesh(geo, this.shade)
      shadow.scale.setScalar(def.r * 1.46)
      shadow.position.y = .48
      shadow.renderOrder = RENDER_ORDER.GROUND_DECAL
      shadow.visible = e.started !== false
      base.add(shadow)
    }
    const ring = this.rings.createMesh(e, relief)
    const ringScale = this.rings.ringScaleFor(e.kind)
    base.add(ring)
    const officer = SC_HERO_ALL_SPECS[e.kind]
    const wc = fieldKind(e)
    const actor = {
      modelTag: tag, body, base, ring, ringScale, shadow, shadowSteps, e, relief,
      soles: body.soles?.bind(body) ?? readSoles(body.root, soleKind),
      flyLift: e.flying ? FLY_ELEVATION : 0,
      lastMorphTarget: e.morphTarget ?? '',
      defKind: e.kind,
      def,
      heroScale: officer?.modelScale ?? 1,
      campaignScale: campaignScale(e.kind,tag),
      wcKind: wc,
      tagUgcModel: e.ugcModel ?? '',
      tagSettled: !tag.startsWith('pending:') && (wc !== undefined || tag === this.#wantedTag(e)),
      tagKind: e.kind,
      tagMorph: e.morphTarget ?? '',
      tagForm: e.heroView?.scForm,
      tagRoster: e.rosterMode,
      tagViewerRoster: this.viewerFrame?.rosterMode,
      tagSkin: this.skinMode,
      tagPod: e.podOpen != null,
      tagAnvil: Boolean(e.anvil),
      tagGhostKit: Boolean(e.ghostKit),
      _wasNetted: false,
      sequence: ++this.#actorSequence,
    }
    if (officer?.tint || e.hero && wc !== undefined) {
      actor.insignia = this.heroWarmup?.takeInsignia(e,base) ?? new FieldInsignia(base,officer ?? def,def.r,applyTacticalGroundDepthBias)
    }
    if (e.x !== undefined && e.y !== undefined) {
      this.place(actor, e.x, e.y, heading(e, def))
    }
    this.scene.add(base)
    this.actors.set(e.id, actor)
  }

  #stampSettledTag(a, e, wc) {
    a.wcKind = wc
    a.tagUgcModel = e.ugcModel ?? ''
    a.tagSettled = true
    a.tagKind = e.kind
    a.tagMorph = e.morphTarget ?? ''
    a.tagForm = e.heroView?.scForm
    a.tagRoster = e.rosterMode
    a.tagViewerRoster = this.viewerFrame?.rosterMode
    a.tagSkin = this.skinMode
    a.tagPod = e.podOpen != null
    a.tagAnvil = Boolean(e.anvil)
    a.tagGhostKit = Boolean(e.ghostKit)
  }

  #refreshActorDef(a, kind) {
    if (a.defKind === kind) return a.def
    a.defKind = kind
    a.def = D[kind]
    a.heroScale = SC_HERO_ALL_SPECS[kind]?.modelScale ?? 1
    return a.def
  }

  #refreshBodyIfChanged(a, e) {
    const wc = fieldKind(e)
    if (wc !== undefined) {
      const ugcModel = e.ugcModel ?? ''
      if (a.wcKind === wc && a.tagUgcModel === ugcModel) return
      if (a.wcKind && a.tagUgcModel === ugcModel && a.body.retargetBuilding?.(wc,e)) {
        a.modelTag='wc3:'+wc+(ugcModel ? ':'+ugcModel : '')
        this.#stampSettledTag(a,e,wc)
        this.#refreshActorDef(a,e.kind)
        a.campaignScale=campaignScale(e.kind,a.modelTag)
        a.ringScale=this.rings.ringScaleFor(e.kind)
        a.ring.scale.set(a.ringScale,1,a.ringScale)
        a.placed=false
        return
      }
    } else if (
      a.tagSettled &&
      a.wcKind === undefined &&
      a.tagKind === e.kind &&
      a.tagMorph === (e.morphTarget ?? '') &&
      a.tagForm === e.heroView?.scForm &&
      a.tagRoster === e.rosterMode &&
      a.tagViewerRoster === this.viewerFrame?.rosterMode &&
      a.tagSkin === this.skinMode &&
      a.tagPod === (e.podOpen != null) &&
      a.tagAnvil === Boolean(e.anvil) &&
      a.tagGhostKit === Boolean(e.ghostKit)
    ) {
      return
    }
    const wantedTag = wc !== undefined ? 'wc3:' + wc + (e.ugcModel ? ':' + e.ugcModel : '') : this.#wantedTag(e)
    if (a.modelTag === wantedTag) {
      this.#stampSettledTag(a, e, wc)
      return
    }
    a.tagSettled = false
    if (wantedTag.startsWith('native:')) {
      const nativeKey = wantedTag.slice(7)
      if (ALL_AUTHORED_KEYS.includes(nativeKey) && !this[nativeKey]) {
        void this.ensureAuthored(nativeKey)
        return
      }
    }
    if (wantedTag.startsWith('sc2:')) {
      const wantedSc2Key = isSuit(wantedTag) ? 'marauder' : wantedTag.slice(4)
      if (isSuit(wantedTag) && !this.sc2.suitField(suitVersion(e))) {
        void this.sc2.loadMarauderField(suitVersion(e))
        return
      }
      // Keep the live unit mesh visible while a dedicated morph/target GLB finishes streaming (never flash fallback cylinder)
      if (!this.sc2.getResolvedGltf(wantedSc2Key)) {
        if (!this.#pendingSc2Loads.has(wantedSc2Key)) {
          this.#pendingSc2Loads.add(wantedSc2Key)
          this.sc2.loadGltf(wantedSc2Key).then(loaded => {
            this.#pendingSc2Loads.delete(wantedSc2Key)
            if (loaded) this.#skinRevision++
          }).catch(error => {
            console.warn('变形模型加载失败，保留当前模型',wantedSc2Key,error)
            this.#pendingSc2Loads.delete(wantedSc2Key)
          })
        }
        return
      }
      if (!isSuit(a.modelTag) && !isSuit(wantedTag) &&
          a.modelTag.startsWith('sc2:') && a.body.retargetMorph?.(wantedSc2Key, e.kind)) {
        const def = this.#refreshActorDef(a, e.kind)
        a.modelTag = wantedTag
        this.#stampSettledTag(a, e, undefined)
        a.ringScale = this.rings.ringScaleFor(e.kind)
        a.ring.scale.set(a.ringScale, 1, a.ringScale)
        if (a.shadow) a.shadow.scale.setScalar(def.r * 1.46)
        a.soles = readSoles(a.body.root, e.kind)
        a.placed = false
        return
      }
    }
    a.body.dispose()
    const {tag, body, soleKind} = this.#createBody(e)
    const def = this.#refreshActorDef(a, e.kind)
    a.modelTag = tag
    if (tag === wantedTag) this.#stampSettledTag(a, e, wc)
    else a.wcKind = tag.startsWith('wc3:') ? tag.slice(4) : undefined
    a.body = body
    a.campaignScale = campaignScale(e.kind,tag)
    a.base.add(body.root)
    a.ringScale = this.rings.ringScaleFor(e.kind)
    a.ring.scale.set(a.ringScale, 1, a.ringScale)
    if (a.shadow) a.shadow.scale.setScalar(def.r * 1.46)
    a.soles = body.soles?.bind(body) ?? readSoles(body.root, soleKind)
    a.placed = false
  }

  place(a, x, z, yaw, dt = 1 / 60) {
    const p = a.base.position
    const flying = !!a.e.flying
    const def = this.#refreshActorDef(a, a.e.kind)
    if (a.relief && (!a.placed || p.x !== x || p.z !== z)) {
      const sample = this.groundHeightAt
      p.set(x, sample(x, z), z)
      const movedShadow = !a.placed || Math.abs(x - (a.shadowFitX ?? -1e9)) + Math.abs(z - (a.shadowFitZ ?? -1e9)) >= 1.5
      if (a.shadow && movedShadow) {
        if (a.shadow.visible) {
          fitFootprint(a.shadow, p, sample)
          a.shadowFitX = x
          a.shadowFitZ = z
          a.shadowDirty = false
        } else {
          a.shadowDirty = true
        }
      }
      const movedRing = !a.placed || Math.abs(x - (a.ringFitX ?? -1e9)) + Math.abs(z - (a.ringFitZ ?? -1e9)) >= 1.5
      if (movedRing) {
        if (a.ring.visible) {
          this.rings.fitRelief(a.ring, p, a.ringScale, sample)
          a.ringFitX = x
          a.ringFitZ = z
          a.ringDirty = false
        } else {
          a.ringDirty = true
        }
      }
      a.body.fitGround?.(x, p.y, z, yaw, sample)
      a.placed = true
      if (!flying && def.speed) {
        const d = def.r * .68
        a.dx = (sample(x + d, z) - sample(x - d, z)) / (2 * d)
        a.dz = (sample(x, z + d) - sample(x, z - d)) / (2 * d)
      } else {
        a.dx = a.dz = undefined
      }
    }
    if (!a.relief) p.set(x, 0, z)
    const extraLift = a.e.flyHeight ?? 0
    if (def?.building && a.flyLift !== undefined) {
      const targetLift = flying ? FLY_ELEVATION : 0
      if (Math.abs(targetLift - a.flyLift) < 0.35) a.flyLift = targetLift
      else a.flyLift += (targetLift - a.flyLift) * (1 - Math.exp(-8.5 * dt))
      a.body.root.position.y = a.flyLift + extraLift
    } else if (a.e.morphTarget === 'sc2_viking_assault') {
      a.flyLift = FLY_ELEVATION * (1 - T.MathUtils.smoothstep(a.e.morphProgress ?? 0, 0.12, 0.92))
      a.body.root.position.y = a.flyLift + extraLift
    } else if (a.e.morphTarget === 'sc2_viking_fighter') {
      a.flyLift = FLY_ELEVATION * T.MathUtils.smoothstep(a.e.morphProgress ?? 0, 0.08, 0.88)
      a.body.root.position.y = a.flyLift + extraLift
    } else {
      a.flyLift = flying ? FLY_ELEVATION : 0
      a.body.root.position.y = a.flyLift + extraLift
    }
    const rotation = a.body.root.rotation
    if (a.dx === undefined || flying || a.e.cliffProgress!=null) rotation.set(0, yaw, 0)
    else {
      const s = Math.sin(yaw), c = Math.cos(yaw)
      const tilt = v => Math.atan(T.MathUtils.clamp(v, -.48, .48))
      rotation.set(-tilt(s * a.dx + c * a.dz), yaw, tilt(c * a.dx - s * a.dz), 'YXZ')
    }
  }

  releaseFootprint(a) {
    a.insignia?.dispose()
    if (!a.relief) return
    if (a.shadow?.geometry) {
      const steps = a.shadowSteps || 0
      if (!this.disposed && steps > 0) {
        let bucket = this.#shadowGeoPool.get(steps)
        if (!bucket) {
          bucket = []
          this.#shadowGeoPool.set(steps, bucket)
        }
        if (bucket.length < 32) bucket.push(a.shadow.geometry)
        else a.shadow.geometry.dispose()
      } else {
        a.shadow.geometry.dispose()
      }
    }
    this.rings.releaseRelief?.(a.ring)
  }

  #acquireRecoveryAura() {
    return this.#recoveryPool.pop() ?? new RecoveryAura()
  }

  #releaseRecoveryAura(aura) {
    if (!aura) return
    aura.root.visible = false
    aura.root.position.set(0, 0, 0)
    aura.root.removeFromParent()
    if (!this.disposed && this.#recoveryPool.length < 16) {
      this.#recoveryPool.push(aura)
    } else {
      aura.dispose()
    }
  }

  remove(id) {
    this.erosion.remove(id)
    const a = this.actors.get(id)
    if (!a) return
    this.releaseFootprint(a)
    this.#releaseRecoveryAura(a.recovery)
    a.recovery = null
    a.body.dispose()
    a.base.removeFromParent()
    this.actors.delete(id)
  }

  previewExplosion(ids, style) {
    for (const id of ids) {
      const actor = this.actors.get(id)
      if (actor) actor.preview ??= style
    }
  }

  respond(events, time, playAt, ended = false) {
    if (!events.length) return
    const lethal = this.#lethalIds, shown = this.#shownIds
    lethal.clear()
    shown.clear()
    let hasDamagingHit = false
    // Only an observed cancellation owns a teardown. Losing sight,
    // switching building tiers and resetting the match are not cancels.
    for(const f of events){
      if (f.type==='delivery' && (f.style==='sc2_drop_mineral' || f.style==='sc2_drop_gas')) {
        // Capture the loaded cargo attachment before sync presents empty hands.
        this.workerFx?.deliver(f,this.actors.get(f.shooterId),time)
        continue
      }
      if (f.type === 'blast' && f.subject) lethal.add(f.subject.id)
      else if (f.type === 'hit' && f.subject && f.hitDamage > 0) hasDamagingHit = true
      if(f.style==='wc_build_cancel' && f.siteId!=null &&
          queuePkbCancel(this.wcEffects.heroArt.pkb,f,this.actors.get(f.siteId),time))continue
      if(f.wcRace!=='wc_orc'||f.siteId==null)continue
      const body=this.actors.get(f.siteId)?.body
      if(!body)continue
      if(f.style==='wc_build_cancel')this.wc3.emitOrcCancel(body,time)
      if(f.style==='wc_build_loop')body.workSoundAt=(f.tick??time*HZ)/HZ
    }
    this.wcEffects.receiveHits(events)
    const landed = hasDamagingHit ? landingCues(events) : EMPTY_MAP
    for (const f of events) {
      if (!f.subject) continue
      const {id, kind} = f.subject
      // A swallowed round and a real hit can occur in the same simulation step.
      // The mirror must not consume the normal hit/death budget for that actor.
      if (f.type === 'mirror' || (f.type === 'hit' && f.style === 'adjacency-blocked')) continue
      const actor = this.actors.get(id)
      const wc = isWc3Kind(kind) ? WC3_UNIT_SPECS[kind] : undefined
      const victim = wc ? actor : undefined
      if (wc && f.type === 'hit' && !lethal.has(id)) {
        if (victim) victim.body.hit?.(f,time)
        else this.#firstContacts.set(id,f)
      }
      // The target snapshot owns erosion, even if some shot FX were
      // culled or batched. Do not also spawn a generic orange explosion.
      if (f.podAdjacency && f.type === 'hit') continue
      // A fist owns its contact sound and sparks. The hit event must not
      // also request the generic bullet effect at a random surface point.
      if (f.type === 'hit' && f.weaponEffect === ANVIL.effect) continue
      const loss = f.type === 'blast'
      if (shown.has(id) || (!loss && lethal.has(id))) continue
      shown.add(id)
      const profile = profiles[kind] ?? {surface: 'machine', height: 32}
      const surface = profile.surface
      const landingSound=landed.get(id)
      if (landingSound && wc3WeaponPack) playAt?.('wc3:'+landingSound,f)
      const fromWc = f.style==='wc_impact' || !!landingSound || !!f.wcContact
      const hitSurface = wc || fromWc ? impactSurface(wc,kind,actor?.e?.shields>0) : null
      const mechanicalForm = actor?.modelTag === 'sc2:scx_odin' || actor?.modelTag === 'sc2:scx_dragoon'
      const height = f.subject.ghost?.phase === 'prone' ? 10 : actor?.body.bounds?.maxY ?? profile.height
      // A visible projectile owns its elemental landing. Keep the separate
      // surface response and give shields priority, even for splash.
      const elemental=f.hitElement && hitSurface!=='shield' &&
        !this.wcEffects.hasContact(f)
      if (elemental || loss && (wc || f.hitDamage!=null)) {
        const handled=this.wcEffects.contact(f,time,height)
        if (handled && !wc && !loss && !f.weaponEffect) {
          const cue=fromWc && contactSound(hitSurface)
          if(cue && !landingSound && wc3WeaponPack)playAt?.('wc3:'+cue,f)
          continue
        }
      }
      const preview = loss && f.cause === 'explosive' ? actor?.preview : undefined
      const skin = skinForRoster(f.subject.rosterMode, this.viewerFrame?.rosterMode, this.skinMode)
      const ordinaryReaper = loss && skin === 'custom' && kind === 'sc2_reaper' && f.deathType === 'normal'
      const style = ordinaryReaper ? 'collapse' : preview ?? (wc ? loss ? wcDeathStyle(wc,f) : wcImpactStyle(wc,f) :
        response(surface, f.cause, loss, f.deathType))
      const groundY = (this.groundHeightAt?.(f.x, f.y) ?? 0) +
        (f.subject.flying ? FLY_ELEVATION : 0)
      if (loss && style !== 'rupture' && style !== 'shatter') {
        const dt = f.deathType ?? (f.cause === 'fire' ? 'fire' : f.cause === 'explosive' ? 'blast' : 'normal')
        const nativeLoss=wc && ownsPkbCasualty(this.wcEffects.heroArt.pkb,f,actor)
        if (wc && !nativeLoss && !wc.building && !wc.attributes.includes('Mechanical') &&
            ['normal','blast','squish','eviscerate'].includes(dt)) {
          this.impacts.emit(contactStyle(hitSurface,f),f,wc.r,height,id,time,groundY)
        } else if (!wc && !mechanicalForm && isBiologicalKind(kind)) {
          if (dt === 'eviscerate') {
            this.sc2.vfx.emitBloodSquirt(this.scene, f.x, groundY + 16, f.y, id, time, 14)
          } else if (isSc2Kind(kind) && (dt === 'normal' || dt === 'blast' || dt === 'squish' || dt === 'eat') &&
            !(skin === 'custom' && kind === 'sc2_firebat' && (dt === 'squish' || dt === 'eat'))) {
            this.sc2.vfx.emitBloodSquirt(this.scene, f.x, groundY + 16, f.y, id, time, dt === 'blast' ? 9 : 6)
          } else if ((isSc2Kind(kind) || kind === 'firebat') && dt === 'silentkill') {
            this.sc2.vfx.emitBloodSquirt(this.scene, f.x, groundY + 18, f.y, id, time, 2)
          }
        }
        const jetPackBurst = skin === 'custom' && kind === 'sc2_reaper' && dt === 'blast'
        const isBuilding = Boolean(D[kind]?.building)
        if (!wc && isSc2Kind(kind) && !(skin === 'custom' && style === 'char') && (mechanicalForm || !isBiologicalKind(kind) || isBuilding || jetPackBurst)) {
          const burstDelay = isBuilding ? 0 : this.sc2.getUnitDeathBurstDelay(kind,id,dt,actor?.modelTag?.slice(4))
          const fxKind = mechanicalForm ? (actor.modelTag === 'sc2:scx_odin' ? 'sc2_thor' : 'sc2_stalker') : kind
          this.sc2.vfx.emitUnitDeathExplosion(this.scene, fxKind, f.x, groundY, f.y, id, time + burstDelay, dt, heading(f.subject))
        } else if (!nativeLoss && !isSc2Kind(kind) && style === 'explode') {
          this.sc2.vfx.emitHeroExplosion(
            this.scene,
            f.x,
            groundY + 14,
            f.y,
            Math.max(0.9, Math.min(2.6, (D[kind]?.r ?? 22) / 24)),
            'orange',
            id,
            time,
          )
        }
        this.fall(f, time, style, height, playAt)
      } else {
        const birth = ended && loss
          ? time - .2
          : (!loss && f.weaponEffect === 'GuassRifle' ? time + .064 : time)
        if (loss && (style === 'rupture' || f.cause === 'explosive')) {
          this.sc2.vfx.emitHeroExplosion(
            this.scene,
            f.x,
            groundY + 12,
            f.y,
            Math.max(0.82, Math.min(2.2, (D[kind]?.r ?? 18) / 24)),
            'orange',
            id,
            birth,
          )
        }
        const atkActor = !loss && f.weaponEffect ? sc2AttackActorForWeapon(f.weaponEffect) : undefined
        // Preserve the SC attacker's own impact art, but let the actual
        // material determine whether a Warcraft target sheds blood or chips.
        const usedSc2Vfx = !loss && !fromWc && (atkActor || !wc && isSc2Kind(kind))
          ? this.sc2.vfx.emitImpact(this.scene, f, birth, groundY, hitSurface, actor)
          : false
        if (!usedSc2Vfx) {
          const responseStyle=!loss && hitSurface ? contactStyle(hitSurface,f) : style
          this.impacts.emit(responseStyle, f, D[kind].r, height, id, birth, groundY)
          if (!loss && responseStyle === 'sparks') {
            this.crispVfx?.emitSparkSpray(f.x, groundY + height * 0.56, f.y, 0, 0, 6, 'orange', id, birth, 2.4)
          }
        }
        // main.ts owns explicit SC weapon sounds. A WC hit owns only its
        // confirmed contact, never the attacker's earlier swing/flight cue.
        if (style !== 'singe' && !atkActor?.impactSoundKey && !landingSound) {
          const sound = !loss && (fromWc||wc) && wc3WeaponPack && contactSound(hitSurface)
          if(sound)playAt?.('wc3:'+sound,f)
          else if(!wc && !fromWc)playAt?.(loss?'blast':'hit',f)
        }
      }
    }
  }

  fall(event, time, style, height, playAt) {
    const {id, kind} = event.subject
    this.erosion.remove(id)
    if (this.fallen.has(id)) return
    if (!this.actors.has(id)) this.add({...event.subject, team:event.team,
      x:event.x, y:event.y, build:event.subject.build ?? 1})
    const a = this.actors.get(id)
    this.actors.delete(id)
    this.#releaseRecoveryAura(a.recovery)
    if (a.insignia) a.insignia.mesh.visible = false
    a.recovery = null
    a.ring.removeFromParent()
    this.place(a, event.x, event.y, heading(event.subject))
    const casualty = new Casualty(a, event, time, style, height, this.volume)
    // Attach corrosive acid or high-voltage arc rig even on bespoke custom units without dedicated SC2 Death*.m3
    if (!a.modelTag.startsWith('sc2:') && !casualty.extraRig) {
      const anchor=casualty.motion?.anchor
      const cue=name=>{if (!isWc3Kind(kind) && casualty.failure!==name)playAt?.(name,event)}
      if (event.deathType === 'disintegrate') {
        this.sc2.vfx.ensureLoaded()
        casualty.extraRig = this.sc2.vfx.createAcidDeathRig(a.body.root,anchor)
        cue('sc2:death_acid')
      } else if (event.deathType === 'electrocute') {
        this.sc2.vfx.ensureLoaded()
        casualty.extraRig = this.sc2.vfx.createElectrocuteDeathRig(a.body.root,anchor)
      } else if (event.deathType === 'eviscerate') {
        cue('sc2:death_eviscerate')
      } else if (event.deathType === 'silentkill') {
        cue('sc2:death_silent')
      } else if (event.deathType === 'eat') {
        cue('sc2:death_eat')
      }
    }
    this.fallen.set(id, casualty)
    return casualty
  }

  #discardLoss(id,loss) {
    this.releaseFootprint(loss.actor)
    loss.dispose()
    this.fallen.delete(id)
  }

  #restoreCorpse(record) {
    // This path is reached on first sight or unloading. Rebuild the pose
    // directly without replaying the impact, blast or audio.
    const {id,kind,angle=0,team,x,y,created}=record
    const projection={subject:{id,kind,angle},team,x,y,restored:true}
    return this.fall(projection,created/HZ,'collapse',D[kind].r*2)
  }

  absorb(id, time, side) {
    this.actors.get(id)?.body.absorb?.(time, side)
  }

  weaponClip(id) { return this.actors.get(id)?.body?.active?.name }

  fire(id, time, style, targetAir, anvilSide, event) {
    const a = this.actors.get(id)
    if (!a) return null
    // The launch sockets follow the arm bones. Resolve them against the
    // visible firing tick, before the next frame interpolates movement.
    if (a.e.mirrorArmor || isSuit(a.modelTag) || a.modelTag === 'native:ghost') this.place(a, a.e.x, a.e.y, heading(a.e))
    else if (a.modelTag.startsWith('sc2:') && event?.weaponEffect) this.place(a,event.x,event.y,heading(a.e),0)
    if (a.e.podOpen != null && event?.podSide) return a.body.launchCell?.(time,event,a.e) ?? null
    if (a.e.anvil) return a.body.strike?.(time, anvilSide ?? a.e.anvilSwing?.side ?? 'right', a.e) ?? null
    if (a.modelTag.startsWith('wc3:') && event) {
      const yaw = !D[a.e.kind].building && event.tx!=null && event.ty!=null ?
        Math.atan2(event.tx-event.x,event.ty-event.y) : heading(a.e)
      this.place(a,event.x,event.y,yaw)
      a.body.fire(time,!!targetAir,event.weaponSlot)
      return a.body.muzzleWorld?.(event.weaponSlot) ?? null
    } else if (a.modelTag === 'native:ghost') a.body.fire(time, a.e)
    else if (a.modelTag === 'native:reaper') a.body.fire(time, style, targetAir)
    else a.body.fire?.(time,event)
    return a.body.muzzleWorld?.() ?? null
  }

  muzzle(id) {
    const a = this.actors.get(id)
    return a?.body.workToolWorld?.() ?? a?.body.muzzleWorld?.() ?? null
  }

  sync(entities, upgrades, time = this.time ?? 0, frame = undefined) {
    if (frame) {
      if (!this.viewerFrame || !frame.tick) {
        if (frame.rules && (frame.playerRace==='wc_nightelf' || frame.aiRace==='wc_nightelf' ||
            frame.players?.some(p=>p.race==='wc_nightelf'))) this.wc3.prepareMoonWell?.()
      }
      this.viewerFrame = frame
      this.wcWorkerFx?.sync(frame)
      if (!this.workerFxRequested && (scFaction(frame.playerRace) || scFaction(frame.aiRace) ||
          frame.players?.some(p=>scFaction(p.race)))) this.prepareWorkerFx()
    }
    if (upgrades && upgrades!==this.upgrades) {
      this.upgrades.clear()
      for (const u of upgrades) this.upgrades.add(u)
    }
    this.forest.sync(entities,frame?.blight,this.treePlacements)
    this.#forestHighlightDirty = true
    if (frame?.rules) this.wcEffects.prepare(entities,frame)
    if (frame?.rules) this.heroWarmup?.prepareLearnable(this.wc3,frame)
    this.#occupied.clear()
    const alive = this.#aliveIds
    alive.clear()
    let hasEntangledMine = this.mineRoots.links.size > 0
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i]
      alive.add(e.id)
      if (!this.workerFxRequested && (scWorkers.has(e.kind) || e.kind.startsWith('scx_') ||
          e.kind.startsWith('sc2_') && !e.resource && !e.kind.startsWith('sc2_camp_critter_') ||
          e.queue?.some(k=>k.startsWith('scx_')||k.startsWith('sc2_')))) this.prepareWorkerFx()
      if (frame && e.team===(frame.viewerTeam ?? 0) && (e.queue?.length || e.reactorJob) && !e.ugcModel) {
        const skin=skinForRoster(e.rosterMode,frame.rosterMode,this.skinMode)
        this.#prepareTraining(e.queue?.[0],skin)
        for(const kind of e.queue??[]){
          if(!kind.startsWith('scx_hero_') || this.#preparedHeroes.has(kind))continue
          this.#preparedHeroes.add(kind)
          this.sc2.prewarmKind(kind,e.team)
        }
        this.#prepareTraining(e.reactorJob,skin)
      }
      if (!hasEntangledMine && e.kind === 'wc3_egol') hasEntangledMine = true
    }
    if (hasEntangledMine) this.mineRoots.sync(entities,time,frame?.viewerTeam ?? 0)
    for (const id of this.actors.keys()) if (!alive.has(id)) this.remove(id)
    alive.clear()
    syncVisibleCorpses(frame,this.fallen,record=>this.#restoreCorpse(record),(id,loss)=>this.#discardLoss(id,loss))
    this.crossRemains.sync(frame,this.fallen,(id,loss)=>this.#discardLoss(id,loss))
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i]
      if (e.resource?.appearance === 'tree') continue
      if (e.kind === 'wc3_ewsp' && e.work?.action==='harvest' && e.boundSlot != null) {
        const mask = this.#occupied.get(e.work.target) ?? 0
        this.#occupied.set(e.work.target,mask | (1 << e.boundSlot))
      }
      let actor = this.actors.get(e.id)
      if (actor && actor.e.team !== e.team) {
        this.remove(e.id)
        actor = undefined
      }
      if (!actor) {
        this.add(e)
        actor = this.actors.get(e.id)
        const hit=this.#firstContacts.get(e.id)
        if (hit) actor.body.hit?.(hit,time)
        if (e.kind === 'sc2_reaper' && this.#passengers.has(e.id)) actor.body.unload?.(time)
      }
      const def = this.#refreshActorDef(actor, e.kind)
      this.erosion.observe(e,time,Boolean(def?.building))
      if (e.kind === 'sc2_ghost') actor.e = e
      if (e.kind === 'sc2_marauder') {
        actor.e = e
        actor.body.syncMirror?.(e.mirrorArmor)
      }
    }
    this.#firstContacts.clear()
    this.#passengers.clear()
    for (let i = 0; i < entities.length; i++) {
      const pids = entities[i].passengerIds
      if (pids) for (let j = 0; j < pids.length; j++) this.#passengers.add(pids[j])
    }
  }

  #preparedHeroes=new Set()
  #prepareTraining(kind,skin) {
    if (!kind?.startsWith('sc2_') || skin==='custom' && (kind==='sc2_ghost' || kind==='sc2_marauder')) return
    this.sc2.prepareTraining(sc2ModelKeyForEntity(kind,skin),kind)
  }

  #syncForestHighlight(selection, hoverId) {
    const rev = this.forest.revision
    const prevSel = this.#lastForestSelection
    let sameSel = !this.#forestHighlightDirty &&
      rev === this.#lastForestRev &&
      hoverId === this.#lastForestHoverId &&
      selection.size === prevSel.length
    if (sameSel) {
      for (let i = 0; i < prevSel.length; i++) {
        if (!selection.has(prevSel[i])) {
          sameSel = false
          break
        }
      }
    }
    if (sameSel) return
    this.#forestHighlightDirty = false
    this.#lastForestRev = rev
    this.#lastForestHoverId = hoverId
    prevSel.length = 0
    for (const id of selection) prevSel.push(id)
    this.forest.highlight(selection, hoverId)
  }

  draw(entities, time, selection, playAt, ended = false) {
    this.animate(entities, time, selection, false)
    this.finish(time, playAt, ended)
  }

  animate(entities, time, selection, snow, nowSec = time, hoverId = undefined, selectSeq = 0, viewBounds = null, dt = 1 / 60) {
    this.time = time
    this.ventTail = 0
    const patchy = typeof snow === 'function'
    this.shade.visible = patchy || !snow
    this.rings.beginFrame(selection, nowSec, selectSeq)
    this.#syncForestHighlight(selection, hoverId)
    if (this.mineRoots.links.size) this.mineRoots.draw(time)
    this.fxBounds = viewBounds
    const hasShield = this.upgrades.has('combat_shield')
    const poses = snow ? entities.slice() : entities
    const minX = viewBounds ? viewBounds.x - 280 : -Infinity
    const maxX = viewBounds ? viewBounds.x + viewBounds.w + 280 : Infinity
    const minY = viewBounds ? viewBounds.y - 280 : -Infinity
    const maxY = viewBounds ? viewBounds.y + viewBounds.h + 520 : Infinity
    const podEntities = this.#podEntities
    const healingMedics = this.#healingMedics
    const visibleRings = this.#visibleRingActors
    const morphChanged = this.#morphChangedActors
    const auraActors = this.#auraActors
    podEntities.length = 0
    healingMedics.length = 0
    visibleRings.length = 0
    morphChanged.length = 0
    auraActors.length = 0
    let visitedActors = 0, lastSequence = 0, ordered = true
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i]
      const a = this.actors.get(e.id)
      if (!a) continue
      visitedActors++
      if (a.sequence<=lastSequence) ordered=false
      lastSequence=a.sequence
      if (e.podOpen != null) podEntities.push(e)
      if (e.kind === 'medic' && e.healingTarget != null) healingMedics.push(e)
      this.#refreshBodyIfChanged(a, e)
      a.e = e
      const def = this.#refreshActorDef(a, e.kind)
      // Only a visible treatment link in the current snapshot can re-enable it.
      if (a.recovery) a.recovery.root.visible = false
      const tree = e.work?.action==='harvest' ? this.forest.at(e.work.target) : null
      if (a.wcKind !== undefined) a.body.harvestTree = !!tree
      if (a.body.mine) a.body.mine.slots = this.#occupied.get(e.id) ?? 0
      if (tree && e.kind === 'wc3_ewsp') {
        const phase = time * 1.94 + e.id * 2.39996
        const radius = Math.max(18, tree.resource.radius + 8)
        this.place(a,tree.x+Math.cos(phase)*radius,tree.y+Math.sin(phase)*radius,-phase,dt)
      } else {
        this.place(a, e.x, e.y, heading(e, def), dt)
      }
      if (a.impaleLift) {
        const dy=this.wcEffects.impaleHeight(a,time)
        a.body.root.position.y+=dy
        a.flyLift+=dy
      }
      const onSnow = patchy ? snow(e.x,e.y) : snow
      if (a.shadow) {
        a.shadow.visible = !onSnow && e.started !== false
        if (a.relief && a.shadowDirty && a.shadow.visible) {
          fitFootprint(a.shadow, a.base.position, this.groundHeightAt)
          a.shadowFitX = e.x
          a.shadowFitZ = e.y
          a.shadowDirty = false
        }
      }
      // SC2 structures have real Build A-D scaffolding animations; only procedural legacy buildings squash Y.
      const unitScale = (e.scale ?? 1) * a.heroScale * a.campaignScale
      const buildY = a.wcKind !== undefined || a.modelTag.startsWith('sc2:') ? 1 : .075 + .925 * (e.build ?? 1)
      a.body.root.scale.set(unitScale, unitScale * buildY, unitScale)
      const selected = selection.has(e.id), hovered = hoverId === e.id
      const ringTeam = this.viewerFrame && (selected || hovered) ? this.#visualTeam(e) : e.team
      this.rings.updateActorRing(a, e, selected, hovered, ringTeam)
      if (a.ring.visible) {
        visibleRings.push(a)
        if (a.relief && a.ringDirty) {
          this.rings.fitRelief(a.ring, a.base.position, a.ringScale, this.groundHeightAt)
          a.ringFitX = e.x
          a.ringFitZ = e.y
          a.ringDirty = false
        }
      }
      a.ring.position.y = .82
      if ((e.morphTarget ?? '') !== a.lastMorphTarget) morphChanged.push(a)
      if (e.castWindup > 0 || e.spell || e.heroView || e.kind === 'wc3_uplg' || e.kind==='scx_emitter' || a._wasNetted) {
        const view = e.heroView
        const netted = Boolean(view?.netted)
        const casting = e.castWindup > 0 && Boolean(e.spell?.startsWith('Spell:'))
        const channeling = !casting && Boolean(e.spell?.startsWith('Channel:'))
        const aura = e.kind === 'wc3_uplg' || hasCampaignStatus(e) || Boolean(view && (
          view.auraIds?.length || view.auraRecipient || view.spikedCarapace ||
          view.immolation || view.manaShield || netted ||
          view.defending || view.avatar || view.chemicalRage || view.wieldingTree || view.polymorph
        ))
        if (casting || channeling || aura || a._wasNetted) auraActors.push(a)
        a._wasNetted = netted
      }
      const entityForBody = a.modelTag === 'native:firebat' && !e.firebat
        ? {...e, firebat: {mode: e.firing ? 'basic' : 'idle', heat: 0, yaw: e.angle, timer: 0}}
        : e
      const inView = e.x >= minX && e.x <= maxX && e.y >= minY && e.y <= maxY
      a.body.update(entityForBody, time, this.windAt, hasShield, inView)
      if (inView && (scWorkers.has(e.kind) ||
          ((e.build<1 || e.morphTarget) && (e.kind.startsWith('sc2_') || e.kind.startsWith('scx_'))))) {
        this.workerFx?.work(e,a.body,time)
      }
      if(inView&&this.fieldLights)this.fieldLights.sample(a,e,time)
      a.insignia?.update(e,time,this.groundHeightAt,a.base.position)
      if (a.modelTag === 'native:firebat') {
        const fb = entityForBody.firebat
        if (fb?.mode === 'basic' || fb?.mode === 'push') {
          const isPush = fb.mode === 'push'
          const yaw = fb.yaw ?? e.angle ?? 0
          const reach = isPush ? 52 : 40
          const lx = e.x + Math.cos(yaw) * reach
          const lz = e.y + Math.sin(yaw) * reach
          const ly = (this.groundHeightAt?.(lx, lz) ?? 0) + 18
          const flicker = 0.88 + 0.14 * Math.sin(time * 47 + e.id * 1.9)
          const hotCol = (fb.heat ?? 0) >= 65 ? 0xff4812 : 0xff7e1c
          this.crispVfx?.pulseContinuousLight(lx, ly, lz, hotCol, (isPush ? 11.2 : 8.2) * flicker, isPush ? 168 : 132)
        }
      }
      if (snow && a.soles && !e.flying) poses[i] = {...e, soles: a.soles()}
      this.ventTail = Math.max(this.ventTail, a.body.ventTail ?? 0)
    }
    // Reentry through fog can change Map insertion order. Preserve the old
    // draw and cue priority if the snapshot order no longer matches it.
    this.#animatedAllActors = ordered && visitedActors === this.actors.size
    this.wcEffects.setFrameAuraActors(this.#animatedAllActors ? auraActors : null)
    // Resolve both ends after terrain placement. Use only current visible
    // actors, including during a target change or a short loss of contact.
    for (let i = 0; i < podEntities.length; i++) {
      const e = podEntities[i]
      const target = e.podTargetId != null ? this.actors.get(e.podTargetId) : null
      let point = null
      if (target && !e.moving) {
        point = target.body.root.getWorldPosition(this.#patientPoint)
        point.y += (profiles[target.e.kind]?.height ?? 32) * .56
        // Aim at the near surface. Keep the dot depth-tested so a wall
        // between the camera and the target can still occlude it.
        const dx=e.x-point.x, dz=e.y-point.z
        const fraction=Math.min(.8,(D[target.e.kind].r*.87)/Math.max(.001,Math.hypot(dx,dz)))
        point.x+=dx*fraction
        point.z+=dz*fraction
      }
      this.actors.get(e.id)?.body.designate?.(point,time)
    }
    // Resolve both ends only after every visible actor has moved onto the
    // current terrain. The simulation alone chooses a patient.
    for (let i = 0; i < healingMedics.length; i++) {
      const e = healingMedics[i]
      const target = this.actors.get(e.healingTarget)
      const medic = this.actors.get(e.id)?.body
      if (!medic || typeof medic.link !== 'function') continue
      if (!target) {
        medic.link(null, 0, time)
        continue
      }
      const point = this.#patientPoint
      // A custom body may be attached to the corresponding SC2 rules unit.
      // Keep the treatment footprint in the visible suit's proportions.
      const kind = target.modelTag === 'native:firebat' ? 'firebat'
        : target.modelTag === 'native:marine' ? 'marine' : target.e.kind
      const height = target.e.ghost?.phase === 'prone' ? 10 : target.modelTag === 'native:reaper'
        ? (target.e.flying ? 43 : 34) : (profiles[kind]?.height ?? 32)
      if (target.body.healingPoint) target.body.healingPoint(point)
      else {
        target.body.root.getWorldPosition(point)
        point.y += height * .62
      }
      // Approximate the near armour surface without raycasting skinned
      // geometry for every medic. Cap it for short or broad ground units.
      const radius = Math.min(D[kind].r * .77, height * .40)
      medic.link(point, radius, time)
      this.crispVfx?.pulseContinuousLight(point.x, point.y + 4, point.z, 0x4af2c8, 3.6, 76)
      // Each medic owns its nozzle. The patient owns just one full-body
      // effect even when several medics converge on the same patient.
      if (!target.recovery) {
        const aura = target.recovery = this.#acquireRecoveryAura()
        aura.root.rotation.y = target.e.id * 2.39996
        aura.root.visible = false
        target.base.add(aura.root)
      }
      if (!target.recovery.root.visible) {
        target.recovery.root.visible = true
        if (target.e.kind === 'sc2_reaper') {
          // The ring stays on the map. Track the patient's upper body
          // throughout the climb instead of leaving the envelope at its feet.
          const centre = target.recovery.root.position.copy(point)
          target.base.worldToLocal(centre)
          centre.y -= height * (target.e.flying ? .52 : .62)
        }
        target.recovery.update(time, height, D[kind].r)
      }
    }
    return poses
  }

  emitSpell(f,time) { this.wcEffects.spell(f,time) }

  emitFieldEvent(f, startVec, endVec, time, groundHeightAt) {
    if (this.wcEffects.shot(f,startVec,endVec,time)) return true
    if (f.type === 'ambush') return true
    if (f.type === 'shot') {
      if (f.style === 'melee' && !f.weaponEffect) {
        this.crispVfx?.emitSparkSpray(endVec.x,endVec.y,endVec.z,endVec.x-f.x,endVec.z-f.y,6,'orange',f.shooterId,time,2.2)
        return true
      }
      if (f.weaponEffect === ANVIL.effect) {
        // The resolved contact is already at the knuckles. No muzzle,
        // launch flash, ribbon or second damage effect on this path.
        const dx=endVec.x-f.x, dz=endVec.z-f.y
        // A still-loading rig supplies the actor origin, not a live socket.
        const at=startVec.x===f.x && startVec.z===f.y ? endVec : startVec
        this.crispVfx?.emitSparkSpray(at.x,at.y,at.z,dx,dz,13,'orange',f.shooterId,time,4.1)
        return true
      }
      if (f.podAdjacency) {
        const kind = this.actors.get(f.podTargetId)?.e.kind
        endVec.y = (groundHeightAt?.(endVec.x,endVec.z) ?? 0) + (profiles[kind]?.height ?? 32)*.62
      }
      // A socket already includes height and flight lift. Displacement
      // spells retain the pre-pull location published at release.
      const aim=f.targetId!=null && !f.podAdjacency && f.scAbility!=='abduct'
        ? this.actors.get(f.targetId)?.body?.impactWorld?.() : undefined
      if (aim) endVec.copy(aim)
      else if (f.targetAir) endVec.y += FLY_ELEVATION
      const shooter = f.shooterId !== undefined ? this.actors.get(f.shooterId) : null
      // A single attack event owns both hits. Only split its visual tracers.
      if (shooter?.body.flight && f.targetAir && f.weaponEffect === 'TwinGatlingCannons') {
        this.sc2.vfx.emitFieldEvent(this.scene, f, shooter.body.flight.muzzle(true,1), endVec.clone(), time, groundHeightAt)
      }
      const isMarineShot = f.weaponEffect === 'GuassRifle' ||
        (!f.weaponEffect && !f.style && (shooter?.e.kind === 'marine' || shooter?.e.kind === 'sc2_marine'))
      if (isMarineShot) {
        const victimId = f.targetId ?? f.mirrorTargetId
        let victim = victimId !== undefined ? this.actors.get(victimId) : null
        // Only old, unbound training shots need positional matching. Never
        // snap a lost target to the next order or a nearby unrelated unit.
        if (victimId==null && !f.weaponEffect && !f.sourceKind && f.tx !== undefined && f.ty !== undefined) {
          let bestD = Infinity
          for (const cand of this.actors.values()) {
            if (cand.e.id === f.shooterId) continue
            const d = Math.hypot(cand.e.x - f.tx, cand.e.y - f.ty)
            if (d <= (D[cand.e.kind]?.r ?? 16) + 18 && d < bestD) {
              bestD = d
              victim = cand
            }
          }
        }
        return this.sc2.vfx.emitFieldEvent(
          this.scene,
          {
            ...f,
            isMarineBurst: true,
            hadFieldShooter: Boolean(shooter),
            isMultiShooterContainer: shooter?.e.kind === 'sc2_bunker',
            emitFirstImpact: !f.weaponEffect,
            targetId: victimId ?? victim?.e.id,
            victimKind: victim?.e.kind,
          },
          startVec,
          endVec,
          time,
          groundHeightAt,
        )
      }
    }
    return this.sc2.vfx.emitFieldEvent(this.scene, f, startVec, endVec, time, groundHeightAt, this.actors.get(f.shooterId))
  }

  hasActiveSelectionPulses(nowSec) {
    return this.rings.hasActivePulses(nowSec)
  }

  #morphCue(a,playAt) {
    const e=a.e, mt=e.morphTarget ?? ''
    if (mt===a.lastMorphTarget) return
    if (mt && (e.morphProgress ?? 0) < 0.38) {
      if (mt === 'sc2_siege_tank_sieged') playAt?.('sc2:siege_morph', e)
      else if (mt === 'sc2_siege_tank') playAt?.('sc2:tank_morph', e)
      else if (mt === 'sc2_viking_assault') playAt?.('sc2:viking_land', e)
      else if (mt === 'sc2_viking_fighter') playAt?.('sc2:viking_lift', e)
    }
    a.lastMorphTarget=mt
  }

  finish(time, playAt, ended, selectionHeight, simSpeed = 1) {
    if (this.#animatedAllActors) {
      this.#animatedAllActors = false
      if (selectionHeight) {
        const rings = this.#visibleRingActors
        for (let i = 0; i < rings.length; i++) {
          const a = rings[i], e = a.e
          if (a.ring.visible) a.ring.position.y = selectionHeight(e.x, e.y, a.ringScale) + .82
        }
      }
      for (const a of this.#morphChangedActors) this.#morphCue(a,playAt)
    } else {
      for (const a of this.actors.values()) {
        const e=a.e
        if (selectionHeight && a.ring.visible) a.ring.position.y=selectionHeight(e.x,e.y,a.ringScale)+.82
        this.#morphCue(a,playAt)
      }
    }
    this.wc3.tickOrcTransients(time,this.windAt)
    this.impacts.draw(time)
    this.wcEffects.draw(time,this.fxBounds)
    this.wcWorkerFx?.draw(this.actors,this.forest,time,this.fxBounds,this.surfaceHeightAt)
    this.workerFx?.draw(time)
    this.sc2.vfx.syncAbilities?.(this.scene,this.viewerFrame,time,this.actors,this.surfaceHeightAt)
    this.sc2.vfx.draw(time, id => this.actors.get(id), playAt, simSpeed)
    for (const [id, loss] of this.fallen) {
      if (!loss.update(time, this.windAt, playAt, ended)) {
        this.#discardLoss(id,loss)
      } else {
        this.ventTail = Math.max(this.ventTail, loss.actor.body.ventTail ?? 0)
        const burst=loss.motion?.splatter
        if(burst&&!loss.emittedSplatter&&loss.previous>=burst.at){
          loss.emittedSplatter=true
          if(loss.previous-burst.at<.32){
            const point=this.#splatterPoint.setFromMatrixPosition(burst.bone.matrixWorld)
            loss.motion.skin.localToWorld(point)
            this.sc2.vfx.emitBloodSquirt(this.scene,point.x,point.y,point.z,id,time,burst.count)
          }
        }
      }
    }
  }

  withImpactMaterials(time,draw) {
    return this.erosion.render(this.actors,time,draw)
  }

  pick(p, camera) {
    let closest, best = 1.25
    for (const {e,body,base} of this.actors.values()) {
      const prof = profiles[e.kind] ?? {height: 32}
      const height = (body.bounds?.maxY ?? prof.height) * (.075 + .925 * (e.build ?? 1))
      const lift = e.flying ? FLY_ELEVATION : body.vault ? body.local.position.y : 0
      const x = body.wisp ? base.position.x : e.x
      const z = body.wisp ? base.position.z : e.y
      if (body.wisp) {
        const glow = camera.project(x,z,body.wisp.root.position.y)
        if (Math.hypot(p.x-glow.x,p.y-glow.y) < Math.max(8,11*camera.scale)) return e
      }
      const low = camera.project(x, z, lift + 2)
      const high = camera.project(x, z, lift + height * .8)
      const radius = Math.max(9, Math.max(D[e.kind].r, body.bounds?.radius ?? 0) * camera.scale)
      const dy = Math.max(0, high.y - p.y, p.y - low.y)
      const d = Math.hypot((p.x - low.x) / radius, dy / (radius * .68))
      if (d < best) { closest = e; best = d }
    }
    const treeHit = this.forest.pickWithScore(p, camera)
    if (!closest) return treeHit?.entity
    if (treeHit && (treeHit.score <= 0 ||
        (treeHit.entity.y > closest.y + 8 && treeHit.score < .92) ||
        treeHit.score + .18 < best)) {
      return treeHit.entity
    }
    return closest
  }

  reset() {
    // A reused stage may have consumed a different set of heroes last game.
    this.sc2.resetTraining()
    this.#preparedHeroes.clear()
    this.heroWarmup?.dispose()
    this.heroWarmup=null
    this.#occupied.clear()
    this.#firstContacts.clear()
    this.#forestHighlightDirty = true
    this.#lastForestRev = -1
    this.#lastForestHoverId = undefined
    this.#lastForestSelection.length = 0
    this.#animatedAllActors = false
    this.#podEntities.length = 0
    this.#healingMedics.length = 0
    this.#visibleRingActors.length = 0
    this.#morphChangedActors.length = 0
    this.#auraActors.length = 0
    this.forest.reset()
    this.mineRoots.reset()
    this.wc3.clearOrcTransients()
    this.wcEffects.reset()
    this.workerFx?.reset()
    this.workerFxRequested=false
    this.wcWorkerFx?.reset()
    this.crossRemains.reset()
    this.#passengers.clear()
    for (const id of this.actors.keys()) this.remove(id)
    for (const loss of this.fallen.values()) {
      this.releaseFootprint(loss.actor)
      loss.dispose()
    }
    this.fallen.clear()
    this.impacts.reset()
    this.erosion.reset()
    this.sc2.vfx.reset()
    this.ventTail = 0
  }

  prepareWorkerFx(){
    this.workerFxRequested=true
    this.workerFx?.prepare()
    this.sc2.vfx.prepareAbilities?.(this.scene)
  }

  async prewarmWorkers(renderer,camera,fieldTarget){
    if (this.disposed || !this.workerFxRequested) return
    await this.workerFx?.prewarm(renderer,camera,this.scene,fieldTarget)
    if (!this.disposed)await this.sc2.vfx.prewarmAbilities?.(renderer,camera,this.scene,fieldTarget)
  }

  // Compile the combat atlas and resident projectile variants against
  // the real field target before the first volley. No actor, flight time
  // or effect slot is consumed. Loaded templates are never drawn directly.
  async prewarmWarcraft(renderer,camera,fieldTarget=null,shadow=null){
    if(this.disposed || !this.viewerFrame?.rules || !renderer || !camera)return
    const {models,b}=this.wcEffects
    const heroes=this.heroWarmup ??= new HeroWarmup()
    heroes.prepareEffects(this.viewerFrame,models)
    await Promise.allSettled([...models.pending])
    if(this.disposed)return
    const holder=new T.Group()
    await this.wcWorkerFx?.prepare(this.viewerFrame,holder,texture=>safeInitTexture(renderer,texture))
    if(this.disposed)return
    if(!this.wcBrushWarm){
      if(b.ready && b.texture)safeInitTexture(renderer,b.texture)
      for(const layer of b.batches){
        const m=new T.Mesh(layer.geo,layer.mesh.material)
        m.frustumCulled=false
        holder.add(m)
      }
    }
    const prepared=models.prepareShaders(holder)
    if(this.wc3.liveBodies.size && !this.wcBrushWarm){
      // The shared one-instance prewarm has a different WebGPU layout
      // from the full impact rings. Keep the exact layouts resident.
      for(const ring of [this.impacts.hot,this.impacts.droplets]){
        const proxy=ring.mesh.clone(false)
        proxy.visible=true
        proxy.frustumCulled=false
        holder.add(proxy)
        this.#pinnedAbilityObjects.push(proxy)
      }
      // Warm the actual pulse shader of a revealed rifleman, without
      // touching its visibility, pulse ages, socket or sound events.
      for(const {body,e} of this.actors.values()){
        if(e.kind!=='sc2_marine' && e.kind!=='marine')continue
        const flash=body?.root?.getObjectByName('RifleFlash')
        if(!flash)continue
        const proxy=flash.clone(false)
        proxy.visible=true
        proxy.frustumCulled=false
        holder.add(proxy)
        break
      }
    }
    const releaseHalls=await prepareHalls(this.wc3,this.viewerFrame.players,holder,p=>this.#visualTeam(p))
    let releaseLosses, releaseGuards, releaseHero, releaseImpale, releaseSpellArt
    let warmed=false
    try{
      if(this.disposed)return
      releaseHero=await heroes.stage(this.wc3,this.viewerFrame,holder,p=>this.#visualTeam(p),
        group=>safeCompile(renderer,group,camera,this.scene,fieldTarget),
        texture=>safeInitTexture(renderer,texture))
      if(this.disposed)return
      if(this.wc3.liveBodies.size){
        this.guardLosses ??= new GuardLossWarmup()
        releaseGuards=await this.guardLosses.stage(this,holder,renderer,e=>this.#wantedTag(e))
        if(this.disposed)return
      }
      if (this.wcEffects.impaleRequested) {
        releaseImpale=await this.wcEffects.impale.warmup(holder,map=>safeInitTexture(renderer,map))
        if (this.disposed)return
      }
      releaseSpellArt=await this.wcEffects.heroArt?.warmup(holder,
        group=>safeCompile(renderer,group,camera,this.scene,fieldTarget),map=>safeInitTexture(renderer,map),camera)
      if(this.disposed)return
      releaseLosses=this.wc3.prepareLosses(holder)
      if(!holder.children.length)return
      await safeCompile(renderer,holder,camera,this.scene,fieldTarget)
      if(!this.disposed && fieldTarget && shadow && this.wc3.liveBodies.size){
        this.#warmFieldShadows(holder,renderer,camera,fieldTarget,shadow)
      }
      warmed=true
      this.wcBrushWarm=true
      for(const entry of prepared)entry.warmed=true
    }finally{
      releaseSpellArt?.()
      releaseImpale?.()
      releaseLosses?.()
      releaseHero?.(warmed && !this.disposed)
      releaseGuards?.(!this.disposed)
      releaseHalls()
      holder.clear()
    }
  }

  async prewarmBuildingGround(renderer,camera,fieldTarget) {
    if (this.disposed || !this.wc3.ground || !renderer || !camera) return
    const holder=new T.Group()
    try {
      await this.wc3.ground.warmup(holder,map=>safeInitTexture(renderer,map))
      if (!this.disposed && holder.children.length) await safeCompile(renderer,holder,camera,this.scene,fieldTarget)
    } finally {holder.clear()}
  }

  async prewarmBuildingSites(renderer,camera,fieldTarget,shadow){
    if(this.disposed || !this.viewerFrame?.rules || !fieldTarget)return
    const factions=(this.viewerFrame.players ?? []).map(p=>({race:p.race,team:this.#visualTeam(p)}))
    if (!factions.length && this.viewerFrame.aiRace==='wc_nightelf') factions.push({race:'wc_nightelf',team:1})
    let uploaded=false
    await prepareSites(this.wc3,this.viewerFrame.playerRace,async holder=>{
      const maps=this.wc3.moonWellAssets?.textures
      if (!uploaded && maps) {
        for (const map of maps) safeInitTexture(renderer,map)
        uploaded=true
      }
      await safeCompile(renderer,holder,camera,this.scene,fieldTarget)
      if(this.disposed)return
      this.#warmFieldShadows(holder,renderer,camera,fieldTarget,shadow)
    },factions)
  }

  // Reuse the construction warmup's offscreen pass for casualties.
  // compileAsync only projects the main camera. Keep the real shadow
  // material and alpha mask, and never defer the first frame of a death.
  #warmFieldShadows(holder,renderer,camera,fieldTarget,shadow){
    const previous=renderer.getRenderTarget()
    try{
      this.scene.add(holder)
      shadow.needsUpdate=true
      renderer.setRenderTarget(fieldTarget)
      renderer.render(this.scene,camera)
    }finally{
      holder.removeFromParent()
      renderer.setRenderTarget(previous)
      shadow.needsUpdate=true
    }
  }

  async prewarmVolume(renderer, camera, fieldTarget = null) {
    if (!renderer || !camera || this.#volumePrewarmed || this.disposed) return
    const vol = this.#volume ?? await this.#ensureVolumeAsync()
    if (!vol || this.disposed || this.#volumePrewarmed) return
    this.#volumePrewarmed = true
    safeInitTexture(renderer, vol.field)
    const holder = new T.Group()
    const rup = new Rupture(
      vol,
      holder,
      1,
      new T.Vector3(0, 1, 0),
      new T.Vector3(0, 0.05, 0),
      0,
      'explode',
    )
    rup.smoke.visible = true
    if (rup.sparks) rup.sparks.visible = true
    this.#pinnedRupture = rup
    await safeCompile(renderer, holder, camera, this.scene, fieldTarget)
  }

  pumpGpuPrewarm(renderer, camera, frameDtMs = 16, fieldTarget = null, aggressive = false) {
    if (!renderer || !camera) return
    this.crispVfx?.prewarm?.(renderer, camera, this.scene, fieldTarget)
    this.impacts?.prewarm?.(renderer, camera, this.scene, fieldTarget)

    // Pre-upload 3D flow texture & pre-compile Rupture volumetric smoke/spark shaders against `fieldTarget` (post-reveal idle frame)
    if (!aggressive && !this.#volumePrewarmed) {
      if (!this.#volume) {
        void this.#ensureVolumeAsync()
        return
      }
      if (frameDtMs > 8.5) return
      this.#volumePrewarmed = true
      safeInitTexture(renderer, this.#volume.field)
      const holder = new T.Group()
      const rup = new Rupture(
        this.#volume,
        holder,
        1,
        new T.Vector3(0, 1, 0),
        new T.Vector3(0, 0.05, 0),
        0,
        'explode',
      )
      rup.smoke.visible = true
      if (rup.sparks) rup.sparks.visible = true
      this.#pinnedRupture = rup
      void safeCompile(renderer, holder, camera, this.scene, fieldTarget)
      return
    }

    // Pre-compile & pin hidden live ability / weapon shaders (`Firebat` flame + `#define VAPOR 1` steam + `VaporTrail`,
    // `Medic` activePaint + `RescueBeam` mist/motes + `RecoveryAura` veil/glints, `Marine` 11-lane `RifleFlash`, `Reaper` thrusters)
    // BEFORE their first in-combat cast so `WebGLProgram` refcounts stay >= 1 and first casts hit 0.00ms GPU cache!
    if (!aggressive && !this.#compilingAuthoredAbility && this.#authoredAbilityQueue.length > 0 && frameDtMs <= 8.5) {
      const {key, team} = this.#authoredAbilityQueue.shift()
      const factory = this[key]
      if (factory) {
        const holder = new T.Group()
        let dummy = null
        let warmAura = null
        let airborne = null
        if (key === 'firebat') {
          safeInitTexture(renderer, this.volume.field)
          dummy = factory.create('firebat', team)
          // Step `push` -> `vent` with gust > 0 so `Embers` (`flame`), `Plume` (`vapor` `#define VAPOR 1`), and `VentTrail` (`cloudMaterial`) are ALL visible!
          dummy.update({id: 1, x: 0, y: 0, moving: false, firebat: {mode: 'push', heat: 0.65, yaw: 0, timer: 0}}, 0.24)
          dummy.update(
            {id: 1, x: 0, y: 0, moving: false, firebat: {mode: 'vent', heat: 0.85, yaw: 0, timer: 1.5}},
            0.34,
            () => ({x: 1, z: 0, gust: 0.85}),
          )
          holder.add(dummy.root)
        } else if (key === 'medic') {
          dummy = factory.create(team)
          dummy.update({id: 1, x: 0, y: 0, moving: false, healingTarget: 2}, 0.25)
          dummy.link(new T.Vector3(18, 16, 0), 10, 0.25)
          warmAura = new RecoveryAura()
          warmAura.root.visible = true
          warmAura.update(0.25, 34, 14)
          holder.add(dummy.root, warmAura.root)
          while (this.#recoveryPool.length < 2) {
            const extra = new RecoveryAura()
            extra.root.visible = false
            this.#recoveryPool.push(extra)
          }
        } else if (key === 'marine') {
          dummy = factory.create('marine', team)
          const flashMesh = dummy.root.getObjectByName('RifleFlash')
          if (flashMesh) flashMesh.visible = true
          holder.add(dummy.root)
        } else if (key === 'reaper') {
          safeInitTexture(renderer, this.volume.field)
          dummy = factory.create(team)
          const jets = dummy.root.getObjectByName('Reaper thrust')
          const collar = dummy.root.getObjectByName('Reaper central nozzle')
          if (jets) jets.visible = true
          if (collar) collar.visible = true
          // The first attacker may enter vision halfway over the cliff.
          // Its wing rig and ground suit use different vertex layouts.
          airborne = factory.air.create(team)
          airborne.thrust(0.2, 1, 0, 0)
          holder.add(dummy.root, airborne.root)
        }

        if (dummy) {
          holder.traverse(n => {
            if (n.isMesh || n.isPoints || n.isSprite || n.isLine) n.frustumCulled = false
          })
          this.#compilingAuthoredAbility = true
          const doneAbility = () => {
            holder.clear()
            if (warmAura) {
              this.#releaseRecoveryAura(warmAura)
            }
            if (this.disposed) {
              dummy.dispose()
              airborne?.dispose()
            } else {
              // Pin offscreen dummy so Three.js never calls `gl.deleteProgram` on unique ability ShaderMaterials
              this.#pinnedAbilityObjects.push(dummy)
              if (airborne) this.#pinnedAbilityObjects.push(airborne)
            }
            this.#compilingAuthoredAbility = false
          }
          safeCompile(renderer, holder, camera, this.scene, fieldTarget).then(doneAbility, doneAbility)
          return
        }
      }
    }

    // Pre-compile `Remains` + `remains-depth-v2` shaders for authored custom & industrial units (1 per post-reveal idle frame)
    if (!aggressive && !this.#compilingAuthoredDeath && this.#authoredDeathQueue.length > 0 && frameDtMs <= 8.5) {
      const key = this.#authoredDeathQueue.shift()
      const factory = key === 'industrial' ? this.industrial : this[key]
      if (factory) {
        const dummy = key === 'industrial'
          ? factory.create('striker', 0)
          : (key === 'firebat' || key === 'marine' ? factory.create(key, 0) : factory.create(0))
        const saved = []
        dummy.root.traverse(node => {
          if (node.isMesh) saved.push({node, liveMat: node.material})
        })
        const warmRemains = new Remains(dummy.root, false, undefined, false)
        if (warmRemains.depth) {
          for (const item of saved) {
            const mats = Array.isArray(item.node.material) ? [...item.node.material] : [item.node.material]
            mats.push(warmRemains.depth)
            item.node.material = mats
          }
        }
        dummy.root.traverse(n => {
          if (n.isMesh || n.isPoints || n.isSprite || n.isLine) n.frustumCulled = false
        })
        this.#compilingAuthoredDeath = true
        const done = () => {
          warmRemains.bindings.length = 0
          for (const item of saved) item.node.material = item.liveMat
          dummy.dispose()
          if (this.disposed) warmRemains.dispose()
          else this.#pinnedAuthoredRemains.push(warmRemains)
          this.#compilingAuthoredDeath = false
        }
        safeCompile(renderer, dummy.root, camera, this.scene, fieldTarget).then(done, done)
        if (!aggressive) return
      }
    }

    this.sc2?.pumpGpuPrewarm(renderer, this.scene, camera, frameDtMs, fieldTarget, aggressive)
  }

  /** Lightweight Out-of-Game prewarm: uploads live textures & compiles live unit shaders without synchronous 3D voxel generation. */
  pumpLiveOnlyGpuPrewarm(renderer, camera, frameDtMs = 16, fieldTarget = null) {
    if (!renderer || !camera) return
    this.sc2?.pumpGpuPrewarm(renderer, this.scene, camera, frameDtMs, fieldTarget, false, true)
  }

  dispose() {
    this.disposed = true
    this.#authoredListeners.clear()
    this.#authoredAbilityQueue.length = 0
    this.#authoredDeathQueue.length = 0
    this.reset()
    for (const po of this.#pinnedAbilityObjects) po?.dispose()
    this.#pinnedAbilityObjects.length = 0
    for (const aura of this.#recoveryPool) aura?.dispose()
    this.#recoveryPool.length = 0
    for (const bucket of this.#shadowGeoPool.values()) {
      for (const g of bucket) g.dispose()
    }
    this.#shadowGeoPool.clear()
    for (const wr of this.#pinnedAuthoredRemains) wr?.dispose()
    this.#pinnedAuthoredRemains.length = 0
    this.#pinnedRupture?.dispose()
    this.#pinnedRupture = null
    this.industrial.dispose()
    for (const factory of this.authored) factory.dispose()
    this.guardLosses?.dispose()
    this.sc2.dispose()
    this.wc3.dispose()
    this.wcEffects.dispose()
    this.workerFx?.dispose()
    this.wcWorkerFx?.dispose()
    this.forest.dispose()
    this.#volume?.dispose()
    this.impacts.dispose()
    this.rings.dispose()
    this.contact.dispose()
    this.shade.map.dispose()
    this.shade.dispose()
  }
}
