// PLACEHOLDER_WC3. A track is immutable and shared by every instance.
// Decode only visible/public tech-tree requests. Never inflate in draw().
import * as T from 'three'
import {WC3_UNIT_SPECS} from '../../../units/wc3-catalog.ts'
import {pkbActionKeys} from './pkb-actions.mjs'
import {wc3PkbIndex,wc3ProjectileArt} from '../../models/wc3/assets.ts'

const pause=()=>new Promise(done=>setTimeout(done,0))

async function decode(loader,parts) {
  let cursor=0
  const stream=new ReadableStream({
    async pull(controller){
      if(cursor===parts.length){controller.close();return}
      if(cursor)await pause()
      const {default:encoded}=await loader.loadModule(parts[cursor++])
      const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(encoded):
        Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))
      controller.enqueue(bytes)
    },
  })
  return new Uint16Array(await new Response(stream.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}

// A portrait and the field may use the same atlas. Decode it once and
// retain it until the last live consumer of the loader is disposed.
const libraries=new WeakMap()
export function acquireLibrary(loader){
  if(!loader?.loadModule)return new PkbLibrary(loader)
  let entry=libraries.get(loader)
  if(!entry || entry.disposed){
    entry=new PkbLibrary(loader)
    libraries.set(loader,entry)
  }
  entry.users++
  return entry
}

export class PkbLibrary {
  users=0
  tracks=new Map()
  textures=new Map()
  jobs=new Map()
  streams=new Map()
  queue=[]
  active=0
  constructor(loader){this.loader=loader}

  async catalogue(){
    if(!wc3PkbIndex || !this.loader?.loadModule || this.disposed || !globalThis.DecompressionStream)return
    if(!this.index)this.index=this.loader.loadModule(wc3PkbIndex).then(({default:catalogue})=>{
      if(!this.disposed){
        this.catalogueData=catalogue
        this.bindings=catalogue.bindings
      }
    }).catch(error=>console.warn('PKB 索引加载失败，保留已有表现',error))
    return this.index
  }

  async texture(i){
    if(!this.textures.has(i)){
      const load=async()=>{
        const {default:src}=await this.loader.loadModule(this.catalogueData.atlases[i])
        const image=new Image()
        image.src=src
        await image.decode()
        if(this.disposed)return
        const texture=new T.Texture(image)
        texture.colorSpace=T.SRGBColorSpace
        texture.flipY=texture.generateMipmaps=false
        texture.minFilter=texture.magFilter=T.LinearFilter
        texture.needsUpdate=true
        return texture
      }
      this.textures.set(i,load())
    }
    return this.textures.get(i)
  }

  ids(keys) {
    const ids=new Set()
    if(!this.bindings)return ids
    const {actors,effects,beams,casualties,structures}=this.bindings
    const add=model=>{if(model)for(const n of model.nodes)ids.add(n.path)}
    for(const key of pkbActionKeys(this.bindings,keys))add(effects[key])
    for(const key of keys){
      if(key==='@beams'){
        for(const n of Object.values(beams))ids.add(n.path)
      }else if(key.startsWith('ugc:'))add(actors[key])
      else if(key.startsWith('wc3_')){
        add(actors[key])
        const spec=WC3_UNIT_SPECS[key],loss=casualties?.[key]
        if(loss?.special)add(effects[loss.special])
        for(const event of loss?.events??[])add(effects[event.key])
        if(spec?.building)for(const k of structures?.fireKeys?.[spec.race]??[])add(effects[k])
        if(key==='wc3_uplg')add(effects.plaguecloud)
        if(key==='wc3_emow')for(const name of Object.values(structures?.moonFallback??{}))add(effects[name])
        const raw=key.slice(4)
        add(effects['wcfx_u'+raw])
        for(const slot of [1,2])add(effects[wc3ProjectileArt[raw+':'+slot]])
      }else{
        add(effects[key])
        add(effects['flight-'+key])
      }
    }
    return ids
  }

  async prepare(keys) {
    if(!keys.length || this.disposed)return
    await this.catalogue()
    if(!this.bindings || this.disposed)return
    await Promise.all(Array.from(this.ids(keys),id=>this.request(id)))
  }

  request(id) {
    if(this.disposed)return
    if(!this.jobs.has(id)){
      const job=new Promise(done=>this.queue.push({id,done}))
      this.jobs.set(id,job)
      this.pump()
    }
    return this.jobs.get(id)
  }

  pump() {
    while(!this.disposed && this.queue.length && this.active<3){
      const {id,done}=this.queue.shift()
      this.active++
      this.load(id).catch(error=>console.warn('PKB 轨迹加载失败，保留已有表现',id,error))
        .finally(()=>{done();this.active--;this.pump()})
    }
  }

  async load(id){
    const desc=this.catalogueData.tracks[id]
    const source=desc.parts[0]
    if(!this.streams.has(source))this.streams.set(source,decode(this.loader,desc.parts))
    const [values,pages]=await Promise.all([this.streams.get(source),
      Promise.all(desc.renderers.map(async r=>({...r,texture:await this.texture(r.atlas)})))])
    if(this.disposed)return
    const offsets=new Uint32Array(desc.frames.length+1)
    for(let i=0;i<desc.frames.length;i++)offsets[i+1]=offsets[i]+desc.frames[i]*20
    if(offsets[desc.frames.length]!==values.length)throw Error('PKB frame size mismatch')
    this.tracks.set(id,{...desc,pages,values,offsets,detached:pages.some(p=>!p.follow)})
  }

  warm(keys,batch,holder,upload){
    for(const id of this.ids(keys)){
      const track=this.tracks.get(id)
      if(!track)continue
      for(const page of track.pages)batch.warm(page,holder,upload)
    }
  }

  dispose(){
    if(this.disposed || --this.users>0)return
    this.disposed=true
    for(const {done} of this.queue)done()
    this.queue.length=0
    for(const job of this.textures.values())job.then(tex=>tex?.dispose(),()=>{})
    this.textures.clear()
    this.tracks.clear()
    this.jobs.clear()
    this.streams.clear()
  }
}
