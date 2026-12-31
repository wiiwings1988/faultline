// PLACEHOLDER_WC3. Birth and both upgrades are composite MDX sequences.
// The field rig owns the visibility of the actual building. A separate
// BirthLink rig occupies the interval where that entire shell is hidden.
import * as T from 'three'
import {clone as cloneRig} from 'three/addons/utils/SkeletonUtils.js'
import {diffuseColor,uniform,uv,vec2} from 'three/tsl'
import {fieldModelScale} from './scale.mjs'
import {sampleBirthTrack} from './birth-track.mjs'
import {wc3BirthPack,wc3ModelPacks} from './assets.ts'
import {disposeRig,loadWc3Pack} from './load.mjs'
import {normalizeSkinnedRigs} from '../sc2/index.mjs'
import {safeCloneMaterial,getBaseEmissive,getBaseNormal,getBaseMetalness,getBaseRoughness,consumeBaseColor,ensureNodeMaterial} from '../tsl-node-material.mjs'
import {RENDER_ORDER} from '../../render-order.mjs'
import {createFactionBirthFx,createFactionBirthFxAssets} from './faction-birth-fx.mjs'
import {createUndeadBirthFx,createUndeadBirthFxAssets} from './undead-birth-fx.mjs'

const chainU=uniform(0).onObjectUpdate(({object})=>object.wcBirthU ?? 0)
const chainUV={getUV:()=>uv().add(vec2(chainU,0))}
const fade = uniform(1).onObjectUpdate(({object})=>object.wcBirthAlpha ?? 1)
const glow = uniform(1).onObjectUpdate(({object})=>object.wcBirthLight ?? 1)

// Native clip milliseconds, independent of the actual build time of each unit.
export function birthValue(curve,ms) {
  if (typeof curve === 'number') return curve
  return sampleBirthTrack(curve.keys,ms,curve.step)
}

function geoset(mesh) {
  const name=mesh.userData.name ?? mesh.name
  return Number(name.slice(name.lastIndexOf('_')+1))
}

function animateLayer(mesh,layer,ms) {
  // The mixer has already sampled GEOA. Do not resurrect another tier or
  // turn a collapsed water plane back on before its spout exists.
  const alpha=T.MathUtils.clamp(birthValue(layer.alpha,ms),0,1)
  mesh.visible=mesh.scale.x>.001 && alpha>0
  mesh.wcBirthAlpha=alpha
  mesh.wcBirthLight=birthValue(layer.light,ms)
  if (layer.scrollU) mesh.wcBirthU=birthValue(layer.scrollU,ms)%1
  if (layer.scroll!=null) mesh.wcWaterfallV=birthValue(layer.scroll,ms)%1
}

function portalMaterial(source,mode) {
  const mat=ensureNodeMaterial(new T.MeshBasicMaterial({map:source.map,side:source.side,
    blending:mode===3 ? T.AdditiveBlending : T.NormalBlending,
    transparent:true,depthWrite:false,toneMapped:false}))
  mat.opacityNode=fade
  mat.forceSinglePass=true
  return mat
}

// The underlying textures and the finished unit's material are shared. Keep
// progress on the drawn mesh, including when several acolytes build at once.
function animatedMaterial(source,layer) {
  const mat=safeCloneMaterial(source)
  if (mat.emissive) mat.emissiveNode=getBaseEmissive(mat).mul(glow)
  // Crane chains use a horizontal TXAN track. Other parts in the same
  // atlas remain stationary, including on two sites at different phases.
  if (layer.scrollU) {
    mat.colorNode=consumeBaseColor(mat).context(chainUV)
    mat.normalNode=getBaseNormal(mat).context(chainUV)
    mat.roughnessNode=getBaseRoughness(mat).context(chainUV)
    mat.metalnessNode=getBaseMetalness(mat).context(chainUV)
  }
  if (layer.mode===2) {
    // The two spectral shells carry their luminous veins in diffuse alpha.
    // Keep the original translucency, but write the front surface depth so
    // the far-side water and fire cannot shine straight through it.
    mat.depthWrite=true
    mat.alphaTest=.004
    mat.emissiveNode=mat.emissiveNode.add(diffuseColor.rgb.mul(glow).mul(.22))
  }
  if (layer.alpha!==1) {
    mat.transparent=true
    mat.opacityNode=fade.mul(source.opacity)
    // Keep the authored cutout at the same UVs as the shell materializes.
    if (source.alphaTest>0) mat.alphaTestNode=fade.mul(source.alphaTest)
  }
  return mat
}

class BirthLink {
  root=new T.Group()
  parts=[]
  constructor(library,model,team) {
    const gltf=library.models.get(model)
    this.model=model
    this.key=model+':'+team
    this.rig=cloneRig(gltf.scene)
    this.root.add(this.rig)
    normalizeSkinnedRigs(this.rig)
    const layers=library.data.rigs[model]
    this.rig.traverse(mesh=>{
      if (!mesh.isMesh) return
      const index=geoset(mesh)
      const layer=layers[index]
      const portal=(model==='ubirth' || model==='necropolisbirth') && index>0
      if (portal) {
        mesh.material=portalMaterial(mesh.material,layer.mode)
      } else {
        const base=library.factory.material(mesh.material,team,true,'',true)
        mesh.material=library.material(base,layer)
      }
      mesh.castShadow=mesh.receiveShadow=mesh.material.depthWrite && !portal
      mesh.renderOrder=mesh.material.transparent ? RENDER_ORDER.MODEL_TRANSPARENT+index*.01 : RENDER_ORDER.OPAQUE_WORLD
      mesh.userData.skipRemains=true
      // The small upper rune planes travel far outside their bind bounds.
      mesh.boundingSphere=new T.Sphere(new T.Vector3(0,100,0),300)
      this.skeleton ??= mesh.skeleton
      this.parts.push({mesh,layer,portal})
    })
    this.mixer=new T.AnimationMixer(this.rig)
    this.anim=this.mixer.clipAction(gltf.animations[0]).setLoop(T.LoopOnce,1).play()
    this.anim.clampWhenFinished=true
  }

  sample(progress,flash) {
    this.anim.time=progress*this.anim.getClip().duration
    this.mixer.update(0)
    for (const {mesh,layer,portal} of this.parts) {
      animateLayer(mesh,layer,progress*60000)
      if (!portal) mesh.wcImpact=flash
    }
  }

  dispose() {
    this.root.removeFromParent()
    this.mixer.stopAllAction()
    this.mixer.uncacheRoot(this.rig)
    this.skeleton?.dispose()
    for (const {mesh,portal} of this.parts) if (portal) mesh.material.dispose()
  }
}

export class BuildingBirthAssets {
  models=new Map()
  idle=new Map()
  materials=new Map()
  constructor(factory) {this.factory=factory}

  pending=new Map()
  sheets=new Map()
  effects=new Map()

  // The three hall levels use the same host rig. Resolve only the links
  // belonging to that rig, never every building from all four factions.
  prepare(spec,hostJob) {
    if (!wc3BirthPack) return
    const key=wc3ModelPacks[spec.id]
    if (!key) return
    if (!this.pending.has(key)) {
      const job=this.load(spec,key,hostJob).catch(error=>{
        this.pending.delete(key)
        console.error('建筑施工资源未能加载，保留完整建筑外形',spec.id,error)
      })
      this.pending.set(key,job)
    }
    return this.pending.get(key)
  }

  async load(spec,key,hostJob) {
    const {loader}=this.factory
    const {default:data}=await loader.loadModule(wc3BirthPack)
    if (this.factory.disposed) return
    this.data=data
    const race=spec.race, effect=data.fx[race]
    if (!this.sheets.has(race)) this.sheets.set(race,loadWc3Pack(loader,data.sheets[race]))
    if (!this.effects.has(effect)) {
      const make=race==='wc_undead' ? createUndeadBirthFxAssets : createFactionBirthFxAssets
      this.effects.set(effect,loader.loadModule(effect).then(({default:raw})=>{
        if (!this.factory.disposed) return make(raw)
      }))
    }
    const [host,sheet,fx]=await Promise.all([hostJob,this.sheets.get(race),this.effects.get(effect)])
    if (!host || this.factory.disposed) return
    if (race==='wc_undead') this.undeadFx=fx
    else this.factionFx=fx
    for (const [code,form] of Object.entries(data.forms)) {
      if (!form.model || wc3ModelPacks['wc3_'+code]!==key) continue
      const id=form.model
      // NEBirth and UBirth are shared by several concurrently loading hosts.
      if (!this.links.has(id)) {
        const job=loadWc3Pack(loader,data.packs[id],{host,sheet}).then(rig=>{
          if (this.factory.disposed) disposeRig(rig)
          else this.models.set(id,rig)
        }).catch(error=>{
          this.links.delete(id)
          throw error
        })
        this.links.set(id,job)
      }
      await this.links.get(id)
      if (this.factory.disposed) return
    }
  }
  links=new Map()

  material(base,layer) {
    if (layer.alpha===1 && layer.light===1 && layer.mode!==2 && !layer.scrollU) return base
    // A given geoset can fade in one sequence and be solid in the next.
    const key=base.uuid+':'+Number(layer.alpha!==1)+':'+Number(!!layer.scrollU)
    if (!this.materials.has(key)) this.materials.set(key,animatedMaterial(base,layer))
    return this.materials.get(key)
  }

  take(model,team) {
    const key=model+':'+team
    const link=this.idle.get(key)
    if (!link) return new BirthLink(this,model,team)
    this.idle.delete(key)
    return link
  }

  release(link) {
    link.root.removeFromParent()
    for (const {mesh} of link.parts) mesh.wcImpact=null
    if (this.factory.disposed || this.idle.has(link.key)) link.dispose()
    else this.idle.set(link.key,link)
  }

  dispose(released) {
    for (const link of this.idle.values()) link.dispose()
    for (const mat of this.materials.values()) mat.dispose()
    for (const gltf of this.models.values()) disposeRig(gltf,released)
    this.undeadFx?.dispose()
    this.factionFx?.dispose()
    this.sheets.clear()
    this.effects.clear()
    this.pending.clear()
    this.links.clear()
    this.idle.clear()
    this.materials.clear()
    this.models.clear()
  }
}

export class BuildingBirth {
  constructor(body,library,teamColor) {
    this.body=body
    this.library=library
    this.teamColor=teamColor
    // Bind targets before attaching the child skeleton, whose names may
    // overlap the host. The upgrade click then only selects an existing action.
    for (const [name,clip] of body.clips) {
      if (/^(birth|stand)( |$)/.test(name)) body.mixer.clipAction(clip)
    }
  }

  form(spec) { return this.library.data?.forms[spec.rawcode] }

  clip(spec) {
    const form=this.form(spec)
    if (form && (!form.model || this.library.models.has(form.model))) return this.body.clips.get(form.clip.toLowerCase())
  }

  begin(spec) {
    this.clear()
    const {body,library}=this
    const form=this.form(spec)
    this.code=spec.rawcode
    this.parts=[]
    this.hidden=[]
    for (const mesh of body.meshes) {
      const layer=form.layers[geoset(mesh)]
      if (!layer) continue
      if (layer.alpha===0) { this.hidden.push(mesh); continue }
      const original=mesh.material
      const mat=library.material(original,layer)
      this.parts.push({mesh,layer,original,order:mesh.renderOrder})
      mesh.material=mat
      if (mat.transparent) mesh.renderOrder=RENDER_ORDER.MODEL_TRANSPARENT+1
    }
    // Both Ziggurat upgrades have their own in-place tracks and turn
    // KATV off. Only the initial tower summon uses the 0.81-scale link.
    if (!form.model) return
    this.link=library.take(form.model,body.team)
    const anchor=body.rig.getObjectByName(T.PropertyBinding.sanitizeNodeName(form.anchor)) ?? body.rig
    anchor.add(this.link.root)
    if (body.dead) return
    const undead=spec.race==='wc_undead'
    const parent=undead ? this.link.root : body.rig
    const start=parent.children.length
    this.fx=undead ? createUndeadBirthFx(parent,this.code,library.undeadFx,this.teamColor)
      : createFactionBirthFx(parent,this.code,library.factionFx,this.teamColor,body)
    // Capture only this attachment's optional particle cards. Keep the
    // birth shell, portals, animated material layers and team meshes intact.
    this.fallbackCards=parent.children.slice(start)
  }

  update(spec,progress,time) {
    if (spec.rawcode!==this.code) this.begin(spec)
    if (spec.ancient && spec!==this.body.spec) {
      // The rooted Tree of Life gets larger with each upgrade.
      this.body.rig.scale.setScalar(T.MathUtils.lerp(fieldModelScale(this.body.spec),fieldModelScale(spec),progress))
    }
    for (const {mesh,layer} of this.parts) animateLayer(mesh,layer,progress*60000)
    for (const mesh of this.hidden) mesh.visible=false
    this.progress=progress
    this.clock=time
    this.link?.sample(progress,this.body.flash)
    if (this.body.dead) {
      this.fx?.dispose()
      this.fx=null
    } else if(!this.pkbOwned)this.fx?.update(progress,time)
  }

  usePkb(active) {
    if (!this.fx || this.pkbOwned===active) return
    this.pkbOwned=active
    if (active) for(const mesh of this.fallbackCards)mesh.visible=false
    else this.fx.update(this.progress,this.clock)
  }

  warmup(holder) {
    if (this.link) for (const {mesh} of this.link.parts) mesh.visible=true
    this.fx?.warmup()
    for (const {mesh,original} of this.parts ?? []) {
      if (original===mesh.material) continue
      const complete=mesh.clone(false)
      complete.material=original
      complete.visible=true
      holder.add(complete)
    }
  }

  clear() {
    if (!this.code) return
    if (this.body.spec.ancient && !this.body.dead) this.body.rig.scale.setScalar(fieldModelScale(this.body.spec))
    this.fx?.dispose()
    this.fx=null
    this.fallbackCards=undefined
    this.pkbOwned=false
    if (this.link) this.library.release(this.link)
    this.link=null
    for (const mesh of this.hidden) mesh.visible=mesh.scale.x>.001
    for (const {mesh,original,order} of this.parts) {
      mesh.material=original
      mesh.renderOrder=order
      mesh.visible=mesh.scale.x>.001
      mesh.wcBirthLight=mesh.wcBirthAlpha=1
    }
    this.hidden=null
    this.parts=null
    this.code=null
  }
}
