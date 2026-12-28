// PLACEHOLDER_WC3 / PLACEHOLDER_SC2. Reuse only packs registered by the main
// game. No reads from reference archives, HTML tags or remote asset paths.
import {tavernReaver,wc3ModelPacks} from '../../../../models/wc3/assets.ts'
import {loadWc3Pack,loadWc3Rig,disposeRig} from '../../../../models/wc3/load.mjs'
import {parseSc2Gltf} from '../../../../sc2/shared-textures.ts'
import {loadMiniMedic} from './mini-medic.mjs'
import {SCENE_PACK_ID} from '../scene/scene-host.ts'
import {storedAppearance} from '../tavern-avatars.ts'

const undead=['uske','ugho','uabo','uskm','unp1','uzg1']
const local=new Set(['Obla','hfoo','ogru','earc','hrif','opeo','edry','esen','Npbm','Nbrn','ntav',...undead])
const defenders=['command_center','bunker','scv','firebat','Marine','medic']
const opening=['Obla','Marine','ntav','nexus','hatchery','mineral_field','mutalisk','phoenix']
const guests=['hfoo','Npbm','Nbrn','Marauder','Zealot','Hydralisk']
const exhibits=['battlecruiser','carrier','overlord','banshee','command_center','pylon']

// The texture cache owns shared image bitmaps. Release only the scene's
// texture handles, skeletons and geometry, including any late arriving rigs.
export function releaseGraphs(roots){
  const resources=new Set()
  for(const root of roots)root.traverse(o=>{
    if(o.isInstancedMesh)resources.add(o)
    if(o.geometry&&!o.isSprite)resources.add(o.geometry)
    if(o.skeleton)resources.add(o.skeleton)
    if(o.shadow)resources.add(o.shadow)
    for(const mat of Array.isArray(o.material)?o.material:[o.material]){
      if(!mat||resources.has(mat))continue
      resources.add(mat)
      for(const t of Object.values(mat))if(t?.isTexture&&!t.isRenderTargetTexture)resources.add(t)
      for(const {value} of Object.values(mat.uniforms??{})) {
        if(value?.isTexture&&!value.isRenderTargetTexture&&!value.isDepthTexture)resources.add(value)
      }
    }
  })
  for(const r of resources)r.dispose()
}

export function createLibrary(loader,check){
  const files=new Map()
  const pendingAvatars=new Map()
  const hasLocal=id=>!!loader.loadModule&&!!wc3ModelPacks['wc3_'+id]
  async function load(id) {
    check()
    if(files.has(id))return
    const wc=local.has(id)
    if(wc&&!hasLocal(id))return
    let model
    if(id==='medic')model=await loadMiniMedic(loader)
    else if(id==='reaver')model=await loadWc3Pack(loader,tavernReaver.modelPack)
    else if(wc) {
      model=await loadWc3Rig(loader,'wc3_'+id)
    }
    else {
      const bytes=await loader.loadBinary('presentation/sc2/packs/model-'+id.toLowerCase()+'.js')
      check()
      model=await parseSc2Gltf(bytes,defenders.includes(id)||id==='smx1_hydralisk'||id==='zergling'||id==='high_templar'?loader:null)
    }
    try{check()}catch(error){
      if(wc||id==='reaver')disposeRig(model)
      else releaseGraphs([model.scene])
      throw error
    }
    files.set(id,model)
  }
  async function group(ids) {
    // Limit parallel decompressions, especially on local image-heavy WC rigs.
    const queue=Array.from(new Set(ids)).filter(id=>id&&!files.has(id))
    const worker=async()=>{while(queue.length)await load(queue.shift())}
    await Promise.all([worker(),worker(),worker()])
    check()
  }
  return {
    files,
    hasLocal,
    async keeper(){
      await load('smx1_hydralisk')
      return files.get('smx1_hydralisk')
    },
    async battle(useUndead){
      const [field]=await Promise.all([
        loader.loadModule?.(SCENE_PACK_ID),
        group([...defenders,...(useUndead?undead:['zergling','baneling'])])
      ])
      return field?.createMenuBaseMeshes??field?.default?.createMenuBaseMeshes
    },
    opening:()=>group([...opening,...(hasLocal('Obla')?[]:['Zealot'])]),
    hall:id=>group([...guests,...exhibits,storedAppearance(id)?.model]),
    // The picker uses static art. Only a confirmed choice needs a hall rig.
    avatar(model){
      if(!pendingAvatars.has(model)){
        pendingAvatars.set(model,load(model).finally(()=>pendingAvatars.delete(model)))
      }
      return pendingAvatars.get(model)
    },
  }
}
