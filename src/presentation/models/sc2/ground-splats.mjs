// PLACEHOLDER_SC2. A ground projection is separate from the model's shadow
// pass. Keep one texture per atlas page, with UVs owned by each fitted mesh.
import * as T from 'three'
import {RENDER_ORDER} from '../../render-order.mjs'
import {safeInitTexture} from '../../stage/renderer.mjs'

function material(spec) {
  return new T.MeshBasicMaterial({
    map:spec.tex,
    transparent:true,
    blending:spec.additive ? T.AdditiveBlending : T.NormalBlending,
    depthWrite:false,
    polygonOffset:true,
    polygonOffsetFactor:-1,
    polygonOffsetUnits:-2,
  })
}

export function createGroundSplat(spec,modelKey) {
  const geo=new T.PlaneGeometry(spec.w,spec.d,10,10).rotateX(-Math.PI/2)
  const {position,uv}=geo.attributes
  const restXZ=new Float32Array(position.count*2)
  for(let i=0;i<position.count;i++) {
    restXZ[i*2]=position.getX(i)
    restXZ[i*2+1]=position.getZ(i)
    position.setY(i,.36)
    if(spec.rect) {
      const [u,v,w,h]=spec.rect
      uv.setXY(i,u+uv.getX(i)*w,v+uv.getY(i)*h)
    }
  }
  geo.userData.restXZ=restXZ
  // fitGround refreshes this sphere whenever terrain moves the vertices.
  geo.computeBoundingSphere()
  const mesh=new T.Mesh(geo,material(spec))
  mesh.name='sc2.splat.'+modelKey
  mesh.renderOrder=RENDER_ORDER.GROUND_DECAL
  mesh.groundStrength=spec.strength??1
  mesh.frustumCulled=true
  return mesh
}

export class GroundSplats {
  pages=new Map()
  jobs=new Map()
  pinned=[]
  disposed=false

  async prepare(pack,loader,onReady) {
    if(this.disposed || !pack)return
    this.pack=pack
    this.loader=loader
    this.onReady=onReady
    const urls=new Set()
    for(const entry of Object.values(pack)) {
      if(!entry.rect)continue // Legacy standalone textures remain lazy.
      urls.add(entry.tex)
      if(entry.variants)for(const variant of entry.variants)urls.add(variant.tex)
    }
    await Promise.all(Array.from(urls,url=>this.request(url)))
  }

  request(url) {
    if(this.disposed || !this.loader)return
    if(!this.jobs.has(url)) {
      const job=this.loader.loadAsync(url).then(async tex=>{
        try {
          await tex.image?.decode?.()
          if(this.disposed) {tex.dispose();return}
          tex.colorSpace=T.SRGBColorSpace
          tex.anisotropy=4
          this.pages.set(url,tex)
          this.onReady(tex)
        } catch(error) {
          tex.dispose()
          throw error
        }
      }).catch(error=>console.warn('星际建筑地贴未能解码，保留建筑实时投影',error))
      this.jobs.set(url,job)
    }
    return this.jobs.get(url)
  }

  find(kind,id,fallback) {
    const base=this.pack?.[kind]??fallback
    if(!base || this.disposed)return null
    const spec=base.variants?.[Math.abs(id??0)%base.variants.length]??base
    const tex=this.pages.get(spec.tex)
    // Never attach a transparent card with an uninitialised black GPU map.
    if(!tex) {this.request(spec.tex);return null}
    return {tex,w:spec.w,d:spec.d,rect:spec.rect,additive:spec.additive,
      strength:spec.strength??.29}
  }

  warm(renderer,holder,geometry,uploaded) {
    if(this.disposed || !this.pack)return
    for(const tex of this.pages.values()) {
      if(uploaded.has(tex))continue
      safeInitTexture(renderer,tex)
      uploaded.add(tex)
    }
    const modes=new Set()
    for(const spec of Object.values(this.pack)) {
      const tex=this.pages.get(spec.tex)
      if(!tex || modes.has(!!spec.additive))continue
      modes.add(!!spec.additive)
      const mat=material({tex,additive:spec.additive})
      this.pinned.push(mat)
      const mesh=new T.Mesh(geometry,mat)
      mesh.frustumCulled=false
      holder.add(mesh)
    }
  }

  dispose() {
    this.disposed=true
    this.pack=this.loader=this.onReady=null
    for(const tex of this.pages.values())tex.dispose()
    for(const mat of this.pinned)mat.dispose()
    this.pinned.length=0
    this.pages.clear()
    this.jobs.clear()
  }
}
