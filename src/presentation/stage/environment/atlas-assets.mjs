import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {finishTerrainPiece,releaseTerrainPieces,loadTerrainPiece} from './terrain-lab.mjs'
import {surfaceIds} from './atlas-materials.mjs'

const pack=name=>'presentation/maps/packs/terrain-atlas-'+name+'.js'
const packFor=id=>id==='D52-02'?'tree':id.startsWith('E')||id==='D52-01'?'edges':
  Number(id.slice(1,3))<=21?'nature':'structures'

// One owner per map. The placement groups share geometry and texture objects.
// Never release a shared buffer when toggling or discarding a single layer.
export class AtlasAssets {
  pending=new Map()
  extents=new Map()
  sources=new Map()
  constructor(loader,uniforms=null,wind=null){
    this.loader=loader
    this.uniforms=uniforms
    this.wind=wind
  }
  once(name,load){
    if(this.disposed)return Promise.reject(Error('场景已关闭。'))
    if(!this.pending.has(name)){
      this.pending.set(name,load().catch(err=>{this.pending.delete(name);throw err}))
    }
    return this.pending.get(name)
  }
  surfaces(){
    return this.once('surfaces',async()=>{
      const mod=await this.loader.loadModule(pack('surfaces'))
      const raw=mod?.default??mod
      const decoded=typeof this.loader.decodeTextures==='function'&&raw&&typeof raw==='object'
        ?await this.loader.decodeTextures(raw)
        :null
      let loader=null
      const maps={}
      const results=await Promise.allSettled(['color','normal','mask'].map(async key=>{
        const img=decoded?.[key]??raw?.[key]
        if(!img)throw Error('地表材质包缺失 '+key)
        let texture
        if(typeof img==='string'){
          loader??=new T.TextureLoader()
          texture=await loader.loadAsync(img)
        }else{
          texture=new T.Texture(img)
        }
        maps[key]=texture
        texture.flipY=false
        texture.colorSpace=T.NoColorSpace
        texture.anisotropy=8
        texture.needsUpdate=true
      }))
      const error=results.find(r=>r.status==='rejected')
      if(error||this.disposed){
        for(const t of Object.values(maps))t.dispose()
        throw error?.reason??Error('场景已关闭。')
      }
      this.textures=maps
      return maps
    })
  }
  finish(root){
    if(this.uniforms)finishTerrainPiece(root,this.uniforms,this.wind)
  }
  models(name){
    return this.once(name,async()=>{
      let source
      if(name==='tree')source=await loadTerrainPiece(this.loader,'tree')
      else{
        const bytes=await this.loader.loadBinary(pack(name))
        const buffer=bytes.byteOffset||bytes.byteLength!==bytes.buffer.byteLength?bytes.slice().buffer:bytes.buffer
        source=(await new GLTFLoader().parseAsync(buffer,'')).scene
      }
      try{
        if(this.disposed)throw Error('场景已关闭。')
        this.finish(source)
        this.sources.set(name,source)
        return source
      }catch(error){releaseTerrainPieces(source);throw error}
    })
  }
  async prepare(ids){
    const keys=new Set(ids.map(packFor))
    await Promise.all([this.surfaces(),...[...keys].map(k=>this.models(k))])
  }
  async item(id){
    if(id.startsWith('G')){
      const textures=await this.surfaces()
      return surfaceSample(id,textures)
    }
    await this.models(packFor(id))
    return this.copy(id)
  }
  extent(id){
    if(!this.extents.has(id)){
      const bounds=new T.Box3().setFromObject(this.copy(id))
      this.extents.set(id,{size:bounds.getSize(new T.Vector3()),center:bounds.getCenter(new T.Vector3())})
    }
    return this.extents.get(id)
  }
  has(id){
    const bank=packFor(id),source=this.sources.get(bank)
    return !!(bank==='tree'?source:source?.getObjectByName(id))
  }
  copy(id){
    const bank=packFor(id),source=this.sources.get(bank)
    const model=bank==='tree'?source:source?.getObjectByName(id)
    if(!model)throw Error('找不到地貌部件 '+id)
    const copy=model.clone()
    if(model.customDepthMaterial)copy.customDepthMaterial=model.customDepthMaterial
    model.traverse(node=>{
      if(node!==model&&node.customDepthMaterial)copy.getObjectByName(node.name).customDepthMaterial=node.customDepthMaterial
    })
    return copy
  }
  dispose(){
    if(this.disposed)return
    this.disposed=true
    for(const root of this.sources.values())releaseTerrainPieces(root)
    for(const map of Object.values(this.textures??{}))map.dispose()
    this.sources.clear()
    this.pending.clear()
    this.extents.clear()
  }
}

// An isolated GM material sample, never attached as a walkable floor.
function surfaceSample(id,textures){
  const n=surfaceIds.indexOf(id)
  if(n<0)throw Error('地表款号不存在。')
  const maps={}
  for(const [key,source] of Object.entries(textures)){
    const t=maps[key]=source.clone()
    if(key==='color')t.colorSpace=T.SRGBColorSpace
    t.offset.set(((n%6)*512+8)/3072,(Math.floor(n/6)*512+504)/3072)
    t.repeat.set(496/3072,-496/3072)
    t.needsUpdate=true
  }
  const material=new T.MeshStandardMaterial({map:maps.color,normalMap:maps.normal,
    normalScale:new T.Vector2(1,-1),metalness:1,roughness:1,metalnessMap:maps.mask,roughnessMap:maps.mask})
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <roughnessmap_fragment>',T.ShaderChunk.roughnessmap_fragment.replace('texelRoughness.g','texelRoughness.r'))
      .replace('#include <metalnessmap_fragment>',T.ShaderChunk.metalnessmap_fragment.replace('texelMetalness.b','texelMetalness.g'))
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance+=diffuseColor.rgb*texture2D(metalnessMap,vMetalnessMapUv).b;')
  }
  const plane=new T.Mesh(new T.PlaneGeometry(140,140).rotateX(-Math.PI/2),material)
  plane.name=id
  plane.userData.localSample=true
  return plane
}
