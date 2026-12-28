// PLACEHOLDER_WC3. All rigs share the main stage clock, camera, shadows and lighting.
import * as T from 'three'
import {attackPoint, attackWeapon, CastPose, clipRate, fieldAction, poseRemaining, selectWc3Clip, selectWc3HitClip, isChannelLoop, swingPoseTime} from './animation.mjs'
import {EntangledMine, WispLight} from './channel.mjs'
import {ConstructionSection} from './construction.mjs'
import {fieldModelScale} from './scale.mjs'
import {MovingCast} from './moving-cast.mjs'
import {applyCastGesture,Wc3PoseOffsets} from './pose-offsets.mjs'
import {Wc3Sockets} from './sockets.mjs'
import {GlaiveTrail,hasGlaiveRig} from './glaive-trail.mjs'
import {createWeaponTrail} from './weapon-trails.mjs'
import {LightSockets} from '../sc2/light-sockets.mjs'
import {applyContact, newContact, Wc3Loss} from './casualty.mjs'
import {loadWc3Rig, disposeRig} from './load.mjs'
import {clone as cloneRig} from 'three/addons/utils/SkeletonUtils.js'
import {Fn, atan, diffuseColor, dot, max, mix, positionGeometry, sin, smoothstep, texture, uniform, vec3, vec4} from 'three/tsl'
import {WC3_UNIT_SPECS, isWc3Kind, isWispBuilding} from '../../../units/wc3-catalog.ts'
import {wc3ModelPacks} from './assets.ts'
import {wc3UgcAssets} from '../../wc3-ugc/asset-pool.ts'
import {RENDER_ORDER} from '../../render-order.mjs'
import {consumeBaseColor, ensureNodeMaterial, getBaseEmissive} from '../tsl-node-material.mjs'
import {attachBattleWeatherCoat} from '../weather-coat.mjs'
import {normalizeSkinnedRigs, enablePaddedCulling} from '../sc2/index.mjs'

const colors = [new T.Color(0x266cff), new T.Color(0xe22c18), new T.Color(0xc6953c)]
const wispEntrySeconds = .85
const tmp = new T.Vector3()
// Team materials are shared across all live clones. Read the flash from
// the drawn object so a hit never brightens its entire squad.
const flash = uniform(new T.Vector3()).onObjectUpdate(({object},self)=>{
  if (object?.wcImpact) self.value.copy(object.wcImpact)
  else self.value.set(0,0,0)
})

export function fieldKind(entity) {
  if (entity.resource?.appearance === 'goldMine') return 'wc3_ngol'
  if (entity.heroView?.polymorph) return entity.heroView.polymorph
  return isWc3Kind(entity.kind) ? entity.kind : undefined
}

function materialFor(source, team, building) {
  const mat = ensureNodeMaterial(source)
  const orm = mat.metalnessMap
  if (orm && mat.map) {
    const base = consumeBaseColor(mat)
    const dye = uniform(colors[team] ?? colors[2])
    mat.colorNode = Fn((_, builder) => {
      if (builder.material?.isShadowPassMaterial) return vec4(1, 1, 1, base.a)
      const light = max(.14, dot(base.rgb, vec3(.32, .52, .16)).mul(1.72))
      return vec4(mix(base.rgb, dye.mul(light), texture(orm).a), base.a)
    })()
  }
  if (mat.transparent) mat.depthWrite = false
  if (mat.aoMap) mat.aoMapIntensity = .76
  const weather = attachBattleWeatherCoat(mat, {structure:building})
  if (weather.emissive) {
    // Let wood grain, armor and team paint show through even on a direct hit.
    // The small floor keeps contact readable on black fabrics at night.
    const response = diffuseColor.rgb.mul(.7).add(.12).mul(building ? .55 : 1)
    weather.emissiveNode = getBaseEmissive(weather).add(flash.mul(response))
  }
  return weather
}

export class Wc3ModelFactory {
  rigs = new Map()
  jobs = new Map()
  materials = new Map()
  splats = new Map()
  bounds = new Map()
  disposed = false
  revision = 0

  constructor(loader, options = {}) {
    this.loader = loader
    this.onBladeSweep = options.onBladeSweep ?? options.glaive ?? null
  }

  setBladeSweep(callback) {
    this.onBladeSweep = callback ?? null
    return this
  }

  load(kind, ugcModelPath) {
    if (ugcModelPath && wc3UgcAssets.hasModel(ugcModelPath)) {
      const ugcRig = wc3UgcAssets.resolveMdxRig(ugcModelPath)
      if (ugcRig) return Promise.resolve(ugcRig)
    }
    const key = wc3ModelPacks[kind]
    if (this.rigs.has(key)) return Promise.resolve(this.rigs.get(key))
    if (this.jobs.has(key)) return this.jobs.get(key)
    const job = loadWc3Rig(this.loader, kind).then(gltf => {
      if (this.disposed) {
        disposeRig(gltf)
        return null
      }
      this.rigs.set(key, gltf)
      this.revision++
      return gltf
    }).finally(() => this.jobs.delete(key))
    this.jobs.set(key, job)
    return job
  }

  awaitLivePendingLoads() {
    return Promise.all(this.jobs.values())
  }

  material(source, team, building, phase = '') {
    const key = source.uuid + ':' + team + ':' + phase
    if (!this.materials.has(key)) {
      const mat = materialFor(source, team, building)
      if (phase) {
        mat.transparent = true
        mat.depthWrite = false
        mat.opacity = phase === 'ethereal' ? .68 : .4
        if (phase === 'ethereal') mat.emissive?.setHex(0x326575)
        mat.alphaTest = Math.min(mat.alphaTest,.19)
        if (phase === 'vortex') {
          // The original volume survives conversion without its emitter
          // or animated UVs. Taper the foot and shear the upper wind bands.
          const p = positionGeometry
          const angle = atan(p.x,p.z)
          const spiral = sin(angle.mul(3).add(p.y.mul(.41)).add(sin(p.y.mul(.16))))
          const crest = smoothstep(-.25,1,spiral)
          const width = smoothstep(3,117,p.y).mul(2.05).add(.29)
          const lean = sin(p.y.mul(.06)).mul(p.y).mul(.09)
          mat.positionNode = vec3(p.x.mul(width).add(lean),p.y,p.z.mul(width))
          mat.colorNode = mix(vec3(.19,.32,.48),vec3(.78,.92,1),crest)
          mat.opacityNode = crest.mul(.54).add(.15).mul(smoothstep(106,128,p.y).oneMinus())
          mat.side = T.DoubleSide
          mat.alphaTest = 0
        }
      }
      this.materials.set(key,mat)
    }
    return this.materials.get(key)
  }

  create(kind, team, entity) {
    return new Wc3Body(this, kind, team, entity)
  }

  hasPlacementModel(kind) {
    return !!wc3ModelPacks[kind] && WC3_UNIT_SPECS[kind]?.building
  }

  createPlacementHologram(kind, onReady) {
    const gltf = this.rigs.get(wc3ModelPacks[kind])
    if (!gltf) {
      if (!this.jobs.has(wc3ModelPacks[kind])) {
        this.load(kind).then(() => onReady?.()).catch(error => console.error('WC3 建筑预览加载失败',kind,error))
      }
      return null
    }
    const root = cloneRig(gltf.scene)
    const spec = WC3_UNIT_SPECS[kind]
    const modelScale = fieldModelScale(spec)
    normalizeSkinnedRigs(root)
    const mixer = new T.AnimationMixer(root)
    const clips = new Map(gltf.animations.map(c => [c.name.toLowerCase().replace(/\s+/g,' '),c]))
    const clip = selectWc3Clip(clips,spec,'stand',{})
    if (clip) mixer.clipAction(clip).play()
    mixer.update(.03)
    const materials = new Map()
    const skeletons = new Set()
    root.traverse(node => {
      if (!node.isMesh) return
      node.visible = node.scale.x > .001
      if (node.skeleton) skeletons.add(node.skeleton)
      if (!node.visible) return
      const source = node.material
      if (!materials.has(source)) {
        materials.set(source,new T.MeshBasicMaterial({map:source.map, color:0x3fffb6,
          alphaTest:source.alphaTest, transparent:true, depthWrite:false, opacity:.63, toneMapped:false}))
      }
      node.material = materials.get(source)
      node.renderOrder = RENDER_ORDER.HOLO_SHELL
      node.castShadow = node.receiveShadow = false
    })
    return {
      root,
      update({invalid,scaleRatio=1,opacity}) {
        root.scale.setScalar(modelScale*scaleRatio)
        for (const mat of materials.values()) {
          mat.color.setHex(invalid ? 0xff4226 : 0x5affe2)
          mat.opacity = opacity ?? .67
        }
      },
      dispose() {
        root.removeFromParent()
        mixer.stopAllAction()
        mixer.uncacheRoot(root)
        for (const mat of materials.values()) mat.dispose()
        for (const skeleton of skeletons) skeleton.dispose()
      },
    }
  }

  dispose() {
    this.disposed = true
    for (const gltf of this.rigs.values()) disposeRig(gltf)
    for (const mat of this.materials.values()) mat.dispose()
    for (const splat of this.splats.values()) splat?.tex.dispose()
    this.rigs.clear()
    this.materials.clear()
    this.splats.clear()
    this.bounds.clear()
  }
}

// Project only low triangles of the actual standing geosets. The two feathered
// passes form contact occlusion and disturbed ground, with a transparent rim.
function baseSplat(meshes) {
  const triangles = []
  let radius = 1
  for (const mesh of meshes) {
    if (!mesh.visible || !mesh.geometry.index || mesh.material.transparent) continue
    const p = mesh.geometry.attributes.position
    const idx = mesh.geometry.index.array
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i], b = idx[i + 1], c = idx[i + 2]
      if (Math.min(p.getY(a), p.getY(b), p.getY(c)) > 6) continue
      for (const k of [a,b,c]) {
        const x = p.getX(k), z = p.getZ(k)
        triangles.push(x, z)
        radius = Math.max(radius, Math.abs(x), Math.abs(z))
      }
    }
  }
  if (!triangles.length) return null
  const size = 256, width = radius * 2.6
  const mask = document.createElement('canvas')
  mask.width = mask.height = size
  const g = mask.getContext('2d')
  g.translate(size / 2, size / 2)
  g.scale(size / width, size / width)
  for (let i = 0; i < triangles.length; i += 6) {
    g.beginPath()
    g.moveTo(triangles[i], triangles[i + 1])
    g.lineTo(triangles[i + 2], triangles[i + 3])
    g.lineTo(triangles[i + 4], triangles[i + 5])
    g.fill()
  }
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  ctx.globalAlpha = .55
  ctx.filter = 'blur(9px)'
  ctx.drawImage(mask, 0, 0)
  ctx.globalAlpha = .83
  ctx.filter = 'blur(3px)'
  ctx.drawImage(mask, 0, 0)
  ctx.clearRect(0, 0, size, 2)
  ctx.clearRect(0, size-2, size, 2)
  ctx.clearRect(0, 0, 2, size)
  ctx.clearRect(size-2, 0, 2, size)
  return {width, tex: new T.CanvasTexture(canvas)}
}

function contactMesh(spec) {
  const geometry = new T.PlaneGeometry(spec.width, spec.width, 12, 12).rotateX(-Math.PI / 2)
  const material = new T.MeshBasicMaterial({
    map:spec.tex, transparent:true, depthWrite:false, polygonOffset:true,
    polygonOffsetFactor:-1, polygonOffsetUnits:-2,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.renderOrder = RENDER_ORDER.GROUND_DECAL
  mesh.userData.skipRemains = true
  mesh.position.y = .32
  return mesh
}

function visibleBounds(root, meshes, fallback = true) {
  // Before mounting the clone, remove the actor's translation and heading.
  // Otherwise a unit first seen on high ground has a permanently shifted box.
  root.parent.updateWorldMatrix(true,false)
  root.updateMatrixWorld(true)
  const inverse = root.parent.matrixWorld.clone().invert()
  const local = new T.Matrix4()
  const bounds = new T.Box3()
  for (const mesh of meshes) {
    if (!mesh.visible || mesh.material.transparent) continue
    local.multiplyMatrices(inverse,mesh.matrixWorld)
    const count = mesh.geometry.attributes.position.count
    const stride = Math.max(1,Math.floor(count/1500))
    for (let i=0;i<count;i+=stride) bounds.expandByPoint(mesh.getVertexPosition(i,tmp).applyMatrix4(local))
  }
  if (bounds.isEmpty()) return fallback ? {minY:0,maxY:32,radius:12,halfX:12,halfZ:12} : null
  const size = bounds.getSize(tmp)
  return {minY:bounds.min.y,maxY:bounds.max.y,radius:Math.min(size.x,size.z)*.42,
    halfX:size.x*.5,halfZ:size.z*.5,centerX:(bounds.min.x+bounds.max.x)*.5,centerZ:(bounds.min.z+bounds.max.z)*.5}
}

class Wc3Body {
  root = new T.Group()
  flash = new T.Vector3()
  contactDecal = false
  clips = new Map()
  meshes = []
  sources = []
  fireUntil = -1
  attackCycle = 0
  casting = new CastPose()
  sockets = new Wc3Sockets()
  poseOffsets = new Wc3PoseOffsets()
  dead = false
  disposed = false
  lastTime = 0
  meleeSweep = null
  #weaponTrail = null

  get weaponTrail() {
    return this.#weaponTrail?.supportsCurrentForm(this) ? this.#weaponTrail : null
  }

  hasMeleeTrail(slot) {
    const activeSlot = slot ?? this.release?.slot ?? this.winding?.slot ?? this.entity?.attackSlot
    if (this.glaive) return activeSlot !== 2 && !this.entity?.heroView?.polymorph
    return Boolean(this.#weaponTrail?.supportsCurrentForm(this, activeSlot))
  }

  constructor(factory, kind, team, entity) {
    this.spec = WC3_UNIT_SPECS[kind]
    this.kind = kind
    this.entity = entity
    this.team = team
    this.factory = factory
    this.root.name = kind
    if (kind === 'wc3_ewsp') this.wisp = new WispLight(this.root, colors[team])
    if (kind === 'wc3_egol') this.mine = new EntangledMine(this.root)
    if (kind === 'wc3_uplg') return
    const customRig = !!entity?.ugcModel && wc3UgcAssets.hasModel(entity.ugcModel)
    const rigBoundKey = customRig ? 'ugc:' + kind + ':' + entity.ugcModel : kind
    const modelScale = fieldModelScale(this.spec, customRig)
    factory.load(kind, entity?.ugcModel).then(gltf => {
      if (!gltf || this.disposed) return
      this.rig = cloneRig(gltf.scene)
      this.rig.scale.setScalar(modelScale)
      this.rig.position.y = this.spec.hoverHeight
      normalizeSkinnedRigs(this.rig)
      const bindPart = node => {
        this.sockets.bind(node)
        if (!node.isMesh) return
        const mat = factory.material(node.material, team, this.spec.building)
        this.meshes.push(node)
        this.sources.push(node.material)
        if (node.skeleton && this.skeleton && node.skeleton.bones[0] === this.skeleton.bones[0]) {
          node.skeleton = this.skeleton
        } else if (node.skeleton) this.skeleton = node.skeleton
        node.material = mat
        node.wcImpact = this.flash
        node.castShadow = !mat.transparent
        node.receiveShadow = true
        node.renderOrder = mat.transparent ? RENDER_ORDER.MODEL_TRANSPARENT : RENDER_ORDER.OPAQUE_WORLD
        enablePaddedCulling(node)
      }
      if (this.spec.building && !this.spec.neutral && !customRig) {
        this.lightSockets = new LightSockets(gltf, this.rig, bindPart)
      } else {
        this.rig.traverse(bindPart)
      }
      this.root.add(this.rig)
      this.mixer = new T.AnimationMixer(this.rig)
      for (const clip of gltf.animations) this.clips.set(clip.name.toLowerCase().replace(/\s+/g, ' '), clip)
      // Ground contacts and mouse bounds must come from the finished form,
      // including buildings whose birth pose has all final geosets hidden.
      // An ancient first revealed on the move still needs the correct
      // foundation when it later takes root. Cache only the rooted footprint.
      const stand = selectWc3Clip(this.clips,this.spec,'stand',this.spec.ancient ? {} : this.entity)
      this.pose(stand, false)
      this.sample(.01)
      if (!factory.bounds.has(rigBoundKey)) factory.bounds.set(rigBoundKey, visibleBounds(this.rig, this.meshes))
      this.bounds = factory.bounds.get(rigBoundKey)
      if (this.spec.building) {
        if (!factory.splats.has(rigBoundKey)) factory.splats.set(rigBoundKey, baseSplat(this.meshes))
        const splat = factory.splats.get(rigBoundKey)
        if (splat) {
          this.contact = contactMesh({...splat, width:splat.width * modelScale})
          this.root.add(this.contact)
          if (this.lastFit) this.fitGround(...this.lastFit)
        }
      }
      if (this.dead) this.loss.attach()
      else {
        if (kind==='wc3_Edem' && !customRig && hasGlaiveRig(this.rig)) {
          this.glaive = new GlaiveTrail(this.rig,{parent:this.root})
        } else if (!customRig) {
          this.#weaponTrail = createWeaponTrail(kind,this.rig)
        }
        this.update(this.entity, this.lastTime, null, false, true)
      }
    }).catch(error => console.error('WC3 模型装配失败', kind, error))
  }

  get hasPortStructure() {
    return !!this.lightSockets && !this.dead && !this.disposed &&
      this.rig.visible && this.root.visible && !this.entity?.uprooted
  }

  lightAnchor(anchor, out) {
    if (!this.hasPortStructure || this.section) return false
    return anchor.local ? this.lightSockets.local(anchor, out) : this.lightSockets.centroid(anchor, out)
  }

  lightSurface(anchor, out) {
    return this.hasPortStructure && !this.section && this.lightSockets.surface(anchor, out)
  }

  constructionLight(fixtures, out) {
    if (!this.hasPortStructure) return false
    if (this.section) {
      // The visible brace is already fitted to ground and follows the
      // construction frontier. It retracts along with the actual scaffold.
      const details = this.section.details
      const post = details?.sites[0]?.post
      if (!details?.group.visible || !post?.visible || post.scale.y < 1) return false
      details.group.localToWorld(out.set(0, .46, 0).applyMatrix4(post.matrix))
      return true
    }
    // Native Birth clips animate their own geosets. Never use a static
    // finished-window coordinate before the wall has actually appeared.
    for (const f of fixtures) {
      if (f.workOnly || (f.anchor.local && f.anchor.node == null)) continue
      if (f.anchor.kind === 'triangle' ? this.lightSurface(f.anchor,out) : this.lightAnchor(f.anchor,out)) return true
    }
    return false
  }

  fitGround(x, y, z, yaw, sample) {
    this.lastFit = [x,y,z,yaw,sample]
    if (!this.contact) return
    const p = this.contact.geometry.attributes.position
    const c = Math.cos(yaw), s = Math.sin(yaw)
    for (let i = 0; i < p.count; i++) {
      const dx = p.getX(i), dz = p.getZ(i)
      p.setY(i, sample(x + c*dx + s*dz, z + c*dz - s*dx) - y)
    }
    p.needsUpdate = true
    this.contact.geometry.computeBoundingSphere()
  }

  fire(time,air=false,slot=this.winding?.slot) {
    if ((this.kind==='wc3_hrtt' || this.kind==='wc3_hmtt') && (slot===2 || (slot==null && air))) {
      this.podSide = ((this.podSide ?? -1) + 1) & 1
    }
    if (time===this.lastFire && (slot ?? this.release?.slot)===this.release?.slot &&
        Boolean(air)===Boolean(this.release?.air)) return
    const weapon=attackWeapon(this.spec,air,slot,this.entity?.uprooted)
    const rate=this.winding?.rate ?? 1
    this.fireUntil = time + Math.min(1.1, (weapon?.cd ?? 1) * .88/rate)
    if (!this.winding && this.lastFire != null) this.attackCycle++
    this.lastFire = time
    this.release = {time,air,slot:weapon?.slot,rate}
    // ActorLayer samples the muzzle immediately after fire(), before the
    // next draw. Seek the real release frame even if a snapshot was skipped.
    if (this.rig && this.entity && !this.dead && !this.entity.heroView?.polymorph) {
      const view={...this.entity,aimAir:air,attackSlot:weapon?.slot}
      const clip=selectWc3Clip(this.clips,this.spec,'attack',view,this.attackCycle)
      if (clip) {
        this.poseOffsets.restore()
        this.movingCast?.restore()
        const anim=this.pose(clip,true)
        anim.time=swingPoseTime(weapon?.damagePoint ?? 0,1,0,clip.duration)
        this.sample(0)
      }
    }
  }

  hit(event,time) {
    const reaction=newContact(event,this.spec,time)
    if (reaction) this.reaction=reaction
  }

  muzzleWorld(slot) {
    return this.sockets.world(this,'weapon',slot)
  }

  castWorld() {return this.sockets.world(this,'cast')}
  impactWorld() {return this.sockets.world(this,'impact')}
  spellRelease(id,time,missile) {this.casting.commit(id,time,missile)}

  pose(clip, once, blend = false) {
    if (!clip) return
    if (this.active !== clip || this.once !== once) {
      const previous = this.anim
      // Scale tracks encode visibility. Blending between different mesh
      // sets briefly reveals both forms, e.g. peasant with two loads.
      const fade = blend && previous && previous.getClip() !== clip &&
        !/birth|death|alternate|upgrade|morph|defend|lumber|gold/i.test(previous.getClip().name + ' ' + clip.name)
        ? Math.min(this.spec.blendTime,.16) : 0
      if (!fade) this.mixer.stopAllAction()
      this.active = clip
      this.once = once
      this.anim = this.mixer.clipAction(clip).reset()
      this.anim.clampWhenFinished = true
      this.anim.setLoop(once ? T.LoopOnce : T.LoopRepeat, once ? 1 : Infinity)
      this.anim.play()
      if (fade) this.anim.crossFadeFrom(previous,fade,false)
    }
    return this.anim
  }

  sample(dt) {
    this.mixer.update(dt)
    // GEOA visibility is encoded as scale tracks. Explicit visibility also
    // excludes hidden variants from health-bar bounds and shadow submission.
    for (const mesh of this.meshes) {
      // Blade Storm's spin pose keeps its animated joints but hides the
      // entire body in favour of a separate effect. Retain those joints.
      if (this.action === 'spin' && !this.dead) mesh.scale.setScalar(1)
      mesh.visible = mesh.scale.x > .001
    }
  }

  clearSection() {
    this.section?.dispose()
    this.section = null
    this.sectionSpec = null
  }

  needsSection(clip) {
    if (!clip) return true
    // A native Death may fairly lose pieces in its final frames. Birth
    // should maintain a grounded visible form throughout its middle stages.
    this.probes ??= new Map()
    if (!this.probes.has(clip)) {
      const birth = /birth/i.test(clip.name)
      const samples = birth ? [.18,.45,.76] : [.23,.45]
      const anim = this.pose(clip,true)
      const hidden = samples.some(time => {
        anim.time = time * clip.duration
        this.sample(0)
        const size = visibleBounds(this.rig,this.meshes,false)
        if (!size) return true
        const h = size.maxY-size.minY
        if (size.radius < 1 && h < 1) return true
        const height = Math.max(4,this.bounds.maxY-this.bounds.minY)
        const raised = size.minY-this.bounds.minY > height*.32 && h < height*.28
        return raised && (birth || size.radius < this.bounds.radius*.24)
      })
      this.probes.set(clip,hidden)
    }
    return this.probes.get(clip)
  }

  constructionPose(spec,e,progress,ruin=false) {
    if (this.sectionSpec !== spec) this.clearSection()
    if (!this.section) {
      const bounds = spec === this.spec ? this.bounds : visibleBounds(this.rig,this.meshes)
      this.section = new ConstructionSection(this,spec,bounds,ruin)
      this.sectionSpec = spec
    }
    this.section.update(progress,!!e.morphTarget)
  }

  holdConstruction(e,progress) {
    const spec = e.morphTarget && WC3_UNIT_SPECS[e.morphTarget] || this.spec
    const birth = selectWc3Clip(this.clips,spec,'birth',e)
    const section = !birth || !/birth/i.test(birth.name) || this.needsSection(birth)
    const clip = section ? selectWc3Clip(this.clips,spec,'stand',e) : birth
    if (!section) this.clearSection()
    const anim = this.pose(clip,true)
    if (anim) anim.time = section ? .01 : Math.max(0,Math.min(clip.duration-.001,progress*clip.duration))
    this.sample(0)
    if (section) this.constructionPose(spec,e,progress)
    return spec
  }

  update(e, time, wind, shield, inView) {
    const build = e.build ?? 1
    if (this.entity?.started === false && e.started !== false && isWispBuilding(this.kind) &&
        build < 1 && !e.morphTarget) {
      this.foundationEntry = new WispLight(this.root, colors[this.team])
      this.foundationEntryAt = time
      this.root.visible = true
    }
    if (this.foundationEntry) {
      const progress = (time-this.foundationEntryAt)/wispEntrySeconds
      if (progress >= 1 || build >= 1 || e.started === false || e.morphTarget) {
        this.foundationEntry.dispose()
        this.foundationEntry = undefined
      } else {
        this.foundationEntry.enterFoundation(e,time,T.MathUtils.clamp(progress,0,1))
      }
    }
    this.entity = e
    const dt = Math.max(0, time - this.lastTime)
    this.wisp?.update(e,time)
    this.mine?.update(e,time)
    if (!this.rig) {
      this.lastTime = time
      return
    }
    if (!inView && this.active && dt < .25) {
      this.glaive?.clear()
      this.#weaponTrail?.clear(this,time)
      return
    }
    this.lastTime = time
    this.poseOffsets.restore()
    this.movingCast?.restore()
    // The Spirit Walker's two kinds have an identical mesh and animation set.
    const phase = e.cloaked || e.burrowed ? 'cloaked' : this.kind === 'wc3_ospm' ? 'ethereal' :
      this.kind === 'wc3_ntor' ? 'vortex' : ''
    if (phase === 'vortex') this.rig.rotation.y = time*5.4
    if (phase !== (this.phase ?? '')) {
      this.clearSection()
      this.phase = phase
      this.meshes.forEach((node,index) => {
        const mat = this.factory.material(this.sources[index],this.team,this.spec.building,phase)
        node.material = mat
        node.castShadow = !mat.transparent
        node.renderOrder = mat.transparent ? RENDER_ORDER.MODEL_TRANSPARENT : RENDER_ORDER.OPAQUE_WORLD
      })
    }
    let action = fieldAction(this.spec,e,time < this.fireUntil || e.firing,this.harvestTree)
    const contact=this.reaction
    const hitClip=contact && time>=contact.at && time<contact.at+contact.duration && action==='stand' ?
      selectWc3HitClip(this.clips,this.spec,e) : undefined
    if (hitClip) action='stand hit'
    if (this.kind === 'wc3_Nalc') {
      const rage = !!e.heroView?.chemicalRage
      if (this.rage !== undefined && this.rage !== rage) {
        this.rageUntil = time + (selectWc3Clip(this.clips,this.spec,'morph',e)?.duration ?? 0)
      }
      this.rage = rage
      if (time < this.rageUntil) action = 'morph'
    }
    const spec = e.morphTarget && WC3_UNIT_SPECS[e.morphTarget] || this.spec
    const channelStart=action==='channel' && this.action==='spell' &&
      this.casting.spell==='Spell:'+e.spell.slice(8) && this.casting.prepared
    this.casting.update(e,time)
    if (action.startsWith('walk') && e.spell?.startsWith('Spell:')) this.movingCast ??= new MovingCast(this.rig)
    this.movingCast?.prepare(spec,this.clips,action,e)
    const prepare = action==='attack' && e.attackWindup>0
    if (prepare) {
      if (!this.winding && this.lastFire!=null) this.attackCycle++
      const remaining=poseRemaining(e.attackWindup,this.winding?.remaining,dt)
      this.winding = {rate:e.attackRate ?? 1,slot:e.attackSlot,remaining}
      this.fireUntil = -1
      this.release = undefined
    } else {
      this.winding = undefined
      if (e.castWindup>0) {
        this.fireUntil=-1
        this.release=undefined
      }
    }
    // A target can disappear on the impact tick. Preserve the firing
    // weapon's air/ground slot for the remainder of the follow-through.
    const strike = action==='attack' && this.release
    const view = strike ? {...e,aimAir:strike.air,attackSlot:strike.slot} : e
    let clip = action==='stand hit' && hitClip ? hitClip : selectWc3Clip(this.clips, spec, action, view, this.attackCycle)
    const section = action === 'birth' && spec.building && (!clip || !/birth/i.test(clip.name) || this.needsSection(clip))
    if (this.section && (!section || this.sectionSpec !== spec)) this.clearSection()
    if (section) clip = selectWc3Clip(this.clips,spec,'stand',e)
    const rooting = action === 'morph' && spec.ancient
    const cast=action==='spell' && this.casting.spell
    const resumeChannel=channelStart && clip===this.active
    const holdChannel=action==='channel' && !isChannelLoop(clip,e.spell?.slice(8))
    const anim = this.pose(clip, action === 'birth' || action === 'attack' || action === 'spell' ||
      action === 'morph' || action==='stand hit' || holdChannel,
      this.action != null && !this.spec.building && !prepare && !strike && !cast && action!=='stand hit')
    if (action==='spell' && this.action==='spell' && this.lastSpell!==e.spell) anim?.reset().play()
    this.lastSpell=e.spell
    if (action === 'spin') {
      this.spinStart ??= time
      this.rig.rotation.y = (time-this.spinStart)*Math.PI*4/clip.duration
    } else if (this.action === 'spin') {
      this.rig.rotation.y = 0
      this.spinStart = undefined
    }
    this.action = action
    const rootProgress = e.morphProgress ?? e.progress ?? 0
    if (anim && (cast || resumeChannel)) {
      anim.time=resumeChannel ? spec.castPointSec%Math.max(.001,clip.duration) :
        this.casting.position(spec.castPointSec,clip.duration)
      this.sample(0)
    } else if (anim && action==='stand hit' && contact) {
      const progress=T.MathUtils.clamp((time-contact.at)/contact.duration,0,1)
      anim.time=Math.min(Math.max(0,clip.duration-.001),Math.min(clip.duration,.72)*progress)
      this.sample(0)
    } else if (anim && holdChannel) {
      // Without a native looping channel, hold the cast pose instead of
      // repeatedly throwing the physical spell or restarting the gesture.
      anim.time=Math.min(Math.max(0,clip.duration-.001),spec.castPointSec || clip.duration*.36)
      this.sample(0)
    } else if (anim && (prepare || strike)) {
      const rate = prepare ? this.winding.rate : strike.rate
      const offset = prepare ? -this.winding.remaining : Math.max(0,time-strike.time)
      anim.time = swingPoseTime(attackPoint(spec,view.aimAir,view.attackSlot,view.uprooted),rate,offset,clip.duration)
      this.sample(0)
    } else if (anim && rooting) {
      anim.time = rootProgress * clip.duration
      this.sample(0)
    } else if (action === 'birth' && spec.building) {
      const progress = T.MathUtils.clamp(e.morphProgress ?? build,0,1)
      if (anim) anim.time = section ? .01 : Math.max(0,Math.min(clip.duration-.001,progress*clip.duration))
      this.sample(0)
      if (section) this.constructionPose(spec,e,progress)
    } else if (anim && action === 'birth') {
      anim.time = Math.max(.02,e.morphProgress ?? build)*clip.duration
      this.sample(0)
    } else {
      // Advance the mixer on the battle clock. Per-clip speed must not
      // accelerate crossfades or a spell immediately following a sprint.
      if (anim) anim.timeScale = clipRate(spec,e,action,clip.name)
      this.sample(Math.min(dt,.25))
      this.movingCast?.sample(this.casting,spec.castPointSec)
    }
    if (this.spec.flying) {
      const ground = Math.max(0,-this.bounds.minY)
      this.rig.position.y = e.flying ? Math.max(0,ground-42) : ground
    }
    // Compose contact and last-resort gestures after authored tracks. The
    // simulation clock still determines all attack/cast and queue timings.
    applyCastGesture(this,e,this.casting)
    if (this.reaction) applyContact(this,time,action==='stand hit')
    this.root.visible = e.started !== false
    // The blade follows the prepared clip, including cancelled wind-ups,
    // never a simulated hit. The orb's ranged slot has a different cue.
    this.glaive?.updateBody(this, inView && view.attackSlot!==2 && !view.heroView?.polymorph)
    this.#weaponTrail?.updateBody(this, time, inView)
    if (this.contact) {
      const contact = rooting ? (e.uprooted ? rootProgress : 1-rootProgress) : e.uprooted ? 0 : build
      this.contact.visible = !e.flying && contact > .08
      this.contact.material.opacity = T.MathUtils.smoothstep(contact, .08, .9)
    }
  }

  fall(event, start, style) {
    this.dead = true
    this.glaive?.dispose()
    this.glaive=undefined
    this.#weaponTrail?.dispose(this,start)
    this.#weaponTrail=undefined
    this.poseOffsets.restore()
    this.movingCast?.dispose()
    this.movingCast=undefined
    this.flash.set(0,0,0)
    this.reaction = undefined
    if (this.wisp) this.wisp.root.visible = false
    this.foundationEntry?.dispose()
    this.foundationEntry = undefined
    this.loss = new Wc3Loss(this,event,start)
    return this.loss
  }

  dispose() {
    this.disposed = true
    this.glaive?.dispose()
    this.#weaponTrail?.dispose(this,this.lastTime)
    this.#weaponTrail = null
    this.clearSection()
    this.poseOffsets.restore()
    this.movingCast?.dispose()
    this.root.removeFromParent()
    this.mixer?.stopAllAction()
    if (this.rig) this.mixer.uncacheRoot(this.rig)
    this.skeleton?.dispose()
    this.mine?.dispose()
    this.wisp?.dispose()
    this.foundationEntry?.dispose()
    if (this.contact) {
      this.contact.material.dispose()
      this.contact.geometry.dispose()
    }
  }
}
