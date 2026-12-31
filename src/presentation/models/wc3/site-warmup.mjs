// PLACEHOLDER_WC3. Use public faction menus, never live production orders.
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

export function buildingUpgrades(race) {
  const upgrades = new Set()
  const queue = workerBuildings(race)
  for (const kind of queue) {
    for (const target of WC3_DEPENDENCIES[kind]?.upgradesTo ?? []) {
      if (upgrades.has(target)) continue
      upgrades.add(target)
      queue.push(target)
    }
  }
  return [...upgrades]
}

export async function prepareSites(factory,race,compile,factions=[]) {
  await prepareBatch(factory,race,workerBuildings(race),compile,0,true)
  // The mine is entangled by the Tree of Life, outside the wisp menu.
  if (race==='wc_nightelf') await prepareBatch(factory,race,['wc3_egol'],compile,0,false)
  const teams=new Set()
  for (const entry of [{race,team:0},...factions]) {
    const key=entry.race+':'+entry.team
    if (teams.has(key) || !entry.race?.startsWith('wc_')) continue
    teams.add(key)
    if (entry.race==='wc_nightelf') await prepareBatch(factory,entry.race,['wc3_emow'],compile,entry.team,false)
    await prepareBatch(factory,entry.race,buildingUpgrades(entry.race),compile,entry.team,false)
  }
}

async function prepareBatch(factory,race,targets,compile,team,placement) {
  const warmKey = kind=>team ? kind+':'+team : kind
  const kinds = targets.filter(k=>factory.hasPlacementModel(k) && !factory.warmSites.has(warmKey(k)))
  // Bound peak GLB decode memory and let the loading overlay paint between batches.
  for (let i=0;i<kinds.length && !factory.disposed;i+=3) {
    const holder = new Group(), bodies = [], previews = [], prepared = [], culling = new Map()
    try {
      await Promise.all(kinds.slice(i,i+3).map(async kind=>{
        try {
          if (!await factory.load(kind) || factory.disposed) return
          const preview = placement && factory.createPlacementHologram(kind)
          if (preview) {
            previews.push(preview)
            holder.add(preview.root)
          }
          // No gameplay ID, actor registration, build cue or simulated time.
          // Target form selects its exact Birth Upgrade clip and caches
          // finished dimensions and ground splat before the tier changes.
          const entity = {kind,team,started:true,build:.58,hp:200,angle:0}
          const body = factory.create(kind,team,entity)
          bodies.push(body)
          await body.ready
          if (!body.rig || factory.disposed) return
          body.update(entity,.21,null,false,true)
          body.birth?.warmup(holder)
          body.moonWell?.warmup()
          if (placement) body.warmSurvey?.(.21)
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
          prepared.push(warmKey(kind))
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
      for (const body of bodies) {
        const reusable=placement || body.kind==='wc3_egol'
        if (reusable && factory.warmSites.has(warmKey(body.kind)) && body.reserveForPlacement?.()) continue
        body.dispose()
      }
      holder.clear()
    }
  }
}
