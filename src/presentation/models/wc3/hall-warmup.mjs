import {wc3ModelPacks} from './assets.ts'
import {precompileWc3RigClips} from './clip-playback.mjs'

// Only the public faction roster is needed. Never query the unseen world for
// enemy structures, coordinates or progression. Use the finished hall rig so
// the first reveal also reuses the measured footprint and ground contact.
const opening = new Map([
  ['wc_human', ['wc3_htow','wc3_hpea']], ['wc_orc', ['wc3_ogre','wc3_opeo']],
  ['wc_nightelf', ['wc3_etol','wc3_ewsp']], ['wc_undead', ['wc3_unpl','wc3_uaco']],
])

// A worker can briefly enter sight, leave, and re-enter while its GLB is
// being decoded. Prepare only the local type, never a hidden actor or pose.
export async function prepareWorkerRigs(factory,players,packs=wc3ModelPacks) {
  if (factory.disposed) return
  const kinds=new Set()
  for (const player of players ?? []) {
    const worker=opening.get(player.race)?.[1]
    if (worker && packs[worker] && !factory.bounds.has(worker)) kinds.add(worker)
  }
  for (const kind of kinds) {
    if (factory.disposed) return
    try {
      const source=await factory.load(kind)
      if (!factory.disposed && source) precompileWc3RigClips(source)
    } catch (error) {
      console.warn('工人模型预热未完成，保留按需加载',kind,error)
    }
  }
}

export async function prepareHalls(factory, players, holder, visualTeam) {
  const requested = new Map()
  for (const player of players ?? []) {
    const kind = opening.get(player.race)?.[0]
    if (kind && !factory.bounds.has(kind) && factory.hasPlacementModel(kind)) {
      requested.set(kind,visualTeam(player))
    }
  }
  const bodies = []
  const workers=prepareWorkerRigs(factory,players)
  await Promise.all([...requested].map(async ([kind,team])=>{
    try {
      const source = await factory.load(kind)
      if (!source || factory.disposed) return
      // No gameplay ID or build cue. Wait for the whole finished rig.
      const body = factory.create(kind,team,{kind,team,started:true,build:1})
      bodies.push(body)
      await body.ready
      if (!body.rig || factory.disposed) return
      body.root.updateMatrixWorld(true)
      body.root.traverseVisible(n=>{ if(n.isMesh)n.frustumCulled=false })
      holder.add(body.root)
    } catch (error) {
      console.warn('主城预热未完成，保留正常按需加载',kind,error)
    }
  }))
  await workers
  return ()=>{for(const body of bodies)body.dispose()}
}
