// PLACEHOLDER_WC3. Warm the shader variants first encountered on a casualty.
// The compile group is never drawn or added to the world. It owns no actors,
// animation clocks, sockets or simulated deaths.
import {Group, Vector3} from 'three'
import {Remains} from '../../effects/remains.mjs'
import {DeathAccent} from './death-art.mjs'

export class LossWarmup {
  variants=new Set()
  shards=[]
  // Remains caches by source material, even when two materials share a
  // program. Warm each distinct source once across all instances so the
  // first fatal frame does not have to build a fresh node graph per part.
  stage(bodies,holder) {
    const additions=new Set()
    const groups=[new Group(),new Group()]
    const sample=bodies.values().next().value
    if(!sample)return
    for(const body of bodies){
      if(!body.rig || body.dead || body.spec.building || body.entity?.ugcModel)continue
      for(const m of body.meshes){
        if(m.isWcBatch || !m.isSkinnedMesh || !m.material || Array.isArray(m.material) || m.userData.skipRemains)continue
        const group=body.spec.deathFlags===2?1:0
        const key=m.material.uuid+':'+group+':'+m.skeleton.bones.length
        if(this.variants.has(key)||additions.has(key))continue
        additions.add(key)
        const proxy=m.clone(false)
        proxy.visible=true
        proxy.frustumCulled=false
        proxy.wcImpact=new Vector3()
        groups[group].add(proxy)
      }
    }
    const leases=[]
    for(let i=0;i<groups.length;i++){
      const g=groups[i]
      if(!g.children.length)continue
      leases.push(new Remains(g,false,undefined,i===0))
      holder.add(g)
    }
    if(!this.shards.length){
      // Pin one instanced fragment layout until the factory is disposed.
      // Disposing the only material immediately would evict the pipeline.
      const root=new Group()
      for(const rigid of [false,true]){
        const accent=new DeathAccent({root,spec:{r:12}}, {subject:{id:0}},
          {rigid,accent:{kind:'cut',color:0x75251d,count:6,life:.9}},new Vector3(),0)
        this.shards.push(accent)
      }
      holder.add(root)
    }
    return ()=>{
      for(const material of leases)material.dispose()
      for(const key of additions)this.variants.add(key)
    }
  }
  dispose(){
    for(const accent of this.shards)accent.dispose()
    this.shards.length=0
    this.variants.clear()
  }
}
