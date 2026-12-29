// PLACEHOLDER_WC3. Only the viewer's own worker menu is needed. Do not
// inspect other players' orders or rely on a particular opening party.
import {Group} from 'three'
import {WC3_DEPENDENCIES, WC3_UNIT_SPECS} from '../../../units/wc3-catalog.ts'

export function workerBuildings(race) {
  const kinds = new Set()
  for (const [kind,spec] of Object.entries(WC3_UNIT_SPECS)) {
    if (!spec.worker || spec.race !== race) continue
    for (const building of WC3_DEPENDENCIES[kind]?.builds ?? []) kinds.add(building)
  }
  return [...kinds]
}

export async function prepareSites(factory,race,compile) {
  const kinds = workerBuildings(race).filter(k=>factory.hasPlacementModel(k) && !factory.warmSites.has(k))
  // Bound peak GLB decode memory and let the loading overlay paint between batches.
  for (let i=0;i<kinds.length && !factory.disposed;i+=3) {
    const holder = new Group(), bodies = [], previews = [], prepared = [], culling = new Map()
    try {
      await Promise.all(kinds.slice(i,i+3).map(async kind=>{
        try {
          if (!await factory.load(kind) || factory.disposed) return
          const preview = factory.createPlacementHologram(kind)
          if (preview) {
            previews.push(preview)
            holder.add(preview.root)
          }
          // No gameplay ID, actor registration, build cue or simulated time.
          const entity = {kind,team:0,started:true,build:.58,hp:200,angle:0}
          const body = factory.create(kind,0,entity)
          bodies.push(body)
          await body.ready
          if (!body.rig || factory.disposed) return
          body.workSoundAt=0
          body.update(entity,.21,null,false,true)
          if (body.orcSite) {
            body.orcSite.puffs.visible = true
            body.orcSite.puffs.count = Math.max(1,body.orcSite.puffs.count)
          }
          holder.add(body.root)
          // Birth hides later geosets. Include every regular material as
          // well as its masked construction form, using the same skin.
          for (const mesh of body.meshes) {
            mesh.visible = true
            const original = body.section?.saved.get(mesh)
            if (!original) continue
            const complete = mesh.clone(false)
            complete.material = original
            holder.add(complete)
          }
          prepared.push(kind)
        } catch (error) {
          console.warn('建筑预热未完成，保留按需加载',kind,error)
        }
      }))
      if (factory.disposed) return
      if (prepared.length) {
        holder.traverseVisible(n=>{
          if (!n.isMesh) return
          culling.set(n,n.frustumCulled)
          n.frustumCulled=false
        })
        holder.updateMatrixWorld(true)
        await compile(holder)
        if (factory.disposed) return
        for (const kind of prepared) factory.warmSites.add(kind)
        // Disposing the last InstancedMesh evicts its WebGPU pipeline.
        // Keep only one detached set of scaffold parts per instance layout.
        for (const body of bodies) {
          const parts = body.orcSite ?? body.section?.details
          if (!parts) continue
          const key = body.orcSite ? 'orc:'+parts.maxTimber : race
          if (factory.siteLayouts.has(key)) continue
          parts.group.removeFromParent()
          parts.body = null
          if (body.orcSite) body.orcSite = null
          else body.section.details = null
          factory.siteLayouts.set(key,parts)
        }
      }
    } finally {
      for (const [mesh,culled] of culling) mesh.frustumCulled = culled
      for (const preview of previews) preview.dispose()
      for (const body of bodies) body.dispose()
      holder.clear()
    }
  }
}
