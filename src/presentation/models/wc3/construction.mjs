import {MathUtils, Matrix4, Vector3} from 'three'
import {abs, float, max, mix, positionWorld, smoothstep, uniform, vec3, vec4} from 'three/tsl'
import {chainMaskNode, consumeBaseColor, getBaseEmissive, safeCloneMaterial, sc2Fbm21Tsl} from '../tsl-node-material.mjs'
import {ConstructionDetails} from './building-site.mjs'

export const siteProfiles = {
  wc_human: {start:.12, spread:.24, tint:[.68,.61,.49], glow:0, ruin:.21, fall:1.65, tilt:.09},
  wc_orc: {start:.10, spread:.33, tint:[.59,.43,.27], glow:0, ruin:.16, fall:1.40, tilt:.17},
  wc_nightelf: {start:.07, spread:.32, tint:[.52,.66,.37], glow:.025, ruin:.12, fall:1.85, tilt:.13},
  wc_undead: {start:.07, spread:.27, tint:[.39,.53,.45], glow:.16, ruin:.19, fall:1.48, tilt:.075},
}

export function siteProfile(race) { return siteProfiles[race] ?? siteProfiles.wc_human }

// Both normal construction and a tier upgrade retain a grounded initial shell.
// Complete buildings must show all of their original geometry at exactly 1.
export function siteCoverage(progress,evolving,profile) {
  const p = MathUtils.clamp(progress,0,1)
  return MathUtils.lerp(evolving ? .62 : profile.start,1.35,p)
}

// A broken Birth clip has no visible geosets, or has compressed every vertex
// into its hidden emitters. Grow the actual finished form in local columns
// with different silhouettes by race, rather than an emissive horizontal cut.
export class ConstructionSection {
  frame = uniform(new Matrix4())
  coverage = uniform(0)
  baseCoverage = uniform(1.4)
  frontier = uniform(1)
  materials = new Map()
  baseMaterials = new Map()
  saved = new Map()
  savedScales = new Map()
  attachments = new Map()

  constructor(body,spec,bounds,ruin=false,options=undefined) {
    this.body = body
    this.spec = spec
    this.profile = siteProfile(spec.race)
    this.bounds = bounds
    this.baseMeshes = options?.baseMeshes?.size ? options.baseMeshes : null
    const h = Math.max(4,bounds.maxY-bounds.minY)
    // The main pass and the shadow pass both read the drawing mesh. A
    // shared mask never captures the first site's transform or progress.
    if (options?.shared) {
      if (!options.shared.has(body.kind)) options.shared.set(body.kind,new Map())
      this.materials = options.shared.get(body.kind)
      this.shared = true
    }
    let nodes
    const isOrc = spec.race === 'wc_orc'
    body.root.updateWorldMatrix(true,true)
    const inverse = body.root.matrixWorld.clone().invert()
    const local = new Matrix4(), vertex = new Vector3()
    for (const mesh of body.meshes) {
      const isBaseShell = Boolean(this.baseMeshes?.has(mesh))
      if (!mesh.visible && !isBaseShell) continue
      if (isBaseShell) {
        this.savedScales.set(mesh,mesh.scale.clone())
        mesh.scale.setScalar(1)
        mesh.visible = true
      }
      // Accessories that occupy only an upper band (flags, ornaments,
      // weapon bits) wait for the surrounding structure to bear them.
      // A transparent emitter should never hover above an unfinished shell.
      local.multiplyMatrices(inverse,mesh.matrixWorld)
      let low=Infinity, high=-Infinity
      const count = mesh.geometry.attributes.position.count
      const stride = Math.max(1,Math.floor(count/512))
      for (let i=0;i<count;i+=stride) {
        const y = (mesh.getVertexPosition(i,vertex).applyMatrix4(local).y-bounds.minY)/h
        low = Math.min(low,y)
        high = Math.max(high,y)
      }
      if (!isBaseShell && low>.24 && high-low<.32) this.attachments.set(mesh,Math.min(1.12,low+.16))
      const source = mesh.material
      const pool = isBaseShell ? this.baseMaterials : this.materials
      if (!pool.has(source)) {
        nodes ??= this.#maskNodes(h)
        const {edge,baseEdge,band,baseBand,crest,edgeGrain} = nodes
        const mat = safeCloneMaterial(source)
        // Same mask in depth, lighting and real shadow passes.
        chainMaskNode(mat,(isBaseShell ? baseEdge : edge).greaterThanEqual(0))
        const base = consumeBaseColor(mat)
        const activeBand = isBaseShell ? baseBand : band
        if (isOrc) {
          // Freshly adzed amber sapwood crest over charred lashing timber.
          const charred = base.rgb.mul(vec3(...this.profile.tint))
          const sapwood = mix(charred,vec3(.92,.67,.39),edgeGrain.mul(.58))
          const tinted = mix(base.rgb,charred,activeBand.mul(.62))
          mat.colorNode = vec4(isBaseShell ? tinted : mix(tinted,sapwood,crest.mul(.68)),base.a)
          if (mat.emissive && !isBaseShell) {
            mat.emissiveNode = getBaseEmissive(mat).add(vec3(.86,.33,.07).mul(.13).mul(crest).mul(edgeGrain))
          }
        } else {
          mat.colorNode = vec4(mix(base.rgb,base.rgb.mul(vec3(...this.profile.tint)),activeBand.mul(.53)),base.a)
          if (this.profile.glow && mat.emissive) {
            mat.emissiveNode = getBaseEmissive(mat).add(vec3(.13,.65,.32).mul(this.profile.glow).mul(activeBand).mul(edgeGrain))
          }
        }
        pool.set(source,mat)
      }
      if (this.shared) mesh.wcSite = this
      this.saved.set(mesh,source)
      mesh.material = pool.get(source)
    }
    if (!ruin && !options?.suppressDetails) this.details = new ConstructionDetails(body,spec,bounds)
  }

  #maskNodes(h) {
    const {spec,bounds} = this
    const x = Math.max(4,bounds.halfX ?? bounds.radius)
    const z = Math.max(4,bounds.halfZ ?? bounds.radius)
    const frame = this.shared ? uniform(new Matrix4()).onObjectUpdate(({object},node)=>{
      node.value.copy(object.wcSite.frame.value)
    }) : this.frame
    const coverage = this.shared ? uniform(0).onObjectUpdate(({object})=>object.wcSite.coverage.value) : this.coverage
    const frontier = this.shared ? uniform(1).onObjectUpdate(({object})=>object.wcSite.frontier.value) : this.frontier
    const p = frame.mul(vec4(positionWorld,1)).xyz
      .sub(vec3(bounds.centerX ?? 0,bounds.minY,bounds.centerZ ?? 0)).div(vec3(x,h,z))
    const raw = sc2Fbm21Tsl(p.xz.mul(2.6))
    const grain = sc2Fbm21Tsl(p.xz.mul(9.2).add(p.y.mul(1.7)))
    const radius = max(abs(p.x),abs(p.z))
    let silhouette = raw.sub(.5)
    if (spec.race === 'wc_human') {
      // Staggered stone courses rising in large neighboring bays.
      silhouette = sc2Fbm21Tsl(p.xz.mul(1.6).floor()).sub(.46).mul(.8)
    } else if (spec.race === 'wc_orc') {
      // Taller corner palisade stakes with rough-hewn timber bays.
      const bay = sc2Fbm21Tsl(p.xz.mul(3.2).floor()).sub(.48).mul(.34)
      silhouette = raw.sub(.5).add(radius.mul(.54).sub(.24)).add(bay)
    } else if (spec.race === 'wc_nightelf') {
      // Growth rises into the central trunk and follows irregular roots.
      silhouette = raw.sub(.5).sub(radius.mul(.7).sub(.35))
    } else if (spec.race === 'wc_undead') {
      // Faceted patches materialize at the summoning front.
      silhouette = raw.sub(.5).add(grain.sub(.5).mul(.62))
    }
    // The frontier becomes quiet near the ground and goes away entirely at
    // completion, avoiding a bright line or an isolated topmost accessory.
    const strength = smoothstep(.03,.22,p.y)
    const edge = coverage.sub(p.y).add(silhouette.mul(this.profile.spread).mul(strength))
    const band = smoothstep(0,.075,edge).oneMinus().mul(strength).mul(frontier)
    const crest = smoothstep(0,.028,edge).oneMinus().mul(strength).mul(frontier)
    const edgeGrain = float(.28).add(grain.mul(.72))
    const baseEdge = this.baseCoverage.sub(p.y).add(silhouette.mul(this.profile.spread*.65).mul(strength))
    const baseBand = smoothstep(0,.065,baseEdge).oneMinus().mul(strength).mul(frontier)
    return {edge,baseEdge,band,baseBand,crest,edgeGrain}
  }

  update(progress,evolving=false) {
    const p = MathUtils.clamp(progress,0,1)
    if (this.baseMeshes && evolving) {
      this.coverage.value = MathUtils.lerp(this.profile.start,1.35,p)
      this.baseCoverage.value = p<=.52 ? 1.4 : MathUtils.lerp(1.35,-.12,MathUtils.smoothstep(p,.52,.94))
    } else {
      this.coverage.value = siteCoverage(p,evolving,this.profile)
      this.baseCoverage.value = 1.4
    }
    this.frontier.value = 1-MathUtils.smoothstep(p,.8,1)
    this.refreshFrame()
    this.updateAttachments()
    this.details?.update(p,evolving)
  }

  updateAttachments() {
    if (this.baseMeshes) {
      const showBase = this.baseCoverage.value > -.05
      for (const mesh of this.baseMeshes) {
        if (showBase) mesh.scale.setScalar(1)
        mesh.visible = showBase
      }
    }
    for (const [mesh,min] of this.attachments) mesh.visible = mesh.scale.x>.001 && this.coverage.value>=min
  }

  refreshFrame() {
    this.body.root.updateWorldMatrix(true,false)
    this.frame.value.copy(this.body.root.matrixWorld).invert()
  }

  collapse(progress,evolving,t,keepWreck) {
    const p = MathUtils.clamp(progress,0,1)
    const initial = this.baseMeshes && evolving
      ? MathUtils.lerp(this.profile.start,1.35,p)
      : siteCoverage(p,evolving,this.profile)
    // Never reveal more construction than the last build snapshot.
    const remain = keepWreck ? Math.min(initial,this.profile.ruin) : -.12
    this.coverage.value = MathUtils.lerp(initial,remain,t)
    if (this.baseMeshes) {
      const baseInit = p<=.52 ? 1.35 : MathUtils.lerp(1.35,-.12,MathUtils.smoothstep(p,.52,.94))
      const baseRemain = keepWreck ? Math.min(Math.max(0,baseInit),this.profile.ruin) : -.12
      this.baseCoverage.value = MathUtils.lerp(baseInit,baseRemain,t)
    }
    this.frontier.value = MathUtils.lerp(1-MathUtils.smoothstep(p,.8,1),1,t)
    this.refreshFrame()
    this.updateAttachments()
    this.details?.update(p,evolving,1-t)
    this.body.orcSite?.collapse(p,evolving,t)
  }

  dispose() {
    for (const [mesh,scale] of this.savedScales) mesh.scale.copy(scale)
    for (const [mesh,original] of this.saved) {
      if (this.shared) delete mesh.wcSite
      mesh.material=original
      if (this.attachments.has(mesh) || this.baseMeshes?.has(mesh)) mesh.visible=mesh.scale.x>.001
    }
    if (!this.shared) for (const material of this.materials.values()) material.dispose()
    for (const material of this.baseMaterials.values()) material.dispose()
    this.details?.dispose()
    this.saved.clear()
    this.savedScales.clear()
    if (!this.shared) this.materials.clear()
    this.baseMaterials.clear()
    this.attachments.clear()
  }
}
