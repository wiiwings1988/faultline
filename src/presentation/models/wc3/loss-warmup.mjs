// PLACEHOLDER_WC3. Warm the shader variants first encountered on a casualty.
// This temporary group draws only into the offscreen loading target.
// It owns no actors, animation clocks, sockets or simulated deaths.
import {Group, Vector3} from 'three'
import {Remains} from '../../effects/remains.mjs'
import {getTslMeta} from '../tsl-node-material.mjs'
import {DeathAccent} from './death-art.mjs'

function geometryLayoutKey(geometry) {
  const attrs = geometry?.attributes
  if (!attrs) return ''
  const names = Object.keys(attrs).sort()
  let out = ''
  for (let i = 0; i < names.length; i++) {
    const name = names[i]
    const a = attrs[name]
    out += `${name}:${a?.itemSize ?? 0}:${a?.normalized ? 1 : 0},`
  }
  return out
}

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
      if(!body.rig || body.dead || body.entity?.ugcModel)continue
      const isBuilding=Boolean(body.spec.building)
      for(const m of body.meshes){
        if(m.isWcBatch || !m.material || Array.isArray(m.material) || m.userData.skipRemains)continue
        if(!isBuilding && !m.isSkinnedMesh)continue
        const group=isBuilding || body.spec.deathFlags===2 ? 1 : 0
        const meta=getTslMeta(m.material)
        const ownerId=(meta.templateSource ?? m.material).uuid
        const bones=m.isSkinnedMesh && m.skeleton ? m.skeleton.bones.length : 0
        const key=`${ownerId}:${meta.templateVariant ?? ''}:${m.material.side ?? 0}:${group}:${bones}:${geometryLayoutKey(m.geometry)}`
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
      // Pin non-luminous and luminous instanced fragment layouts until the
      // factory is disposed so neither physical shards nor spirit/fire motes
      // evict or cold-build their pipeline on first fatal use.
      const root=new Group()
      for(const [rigid,kind,color] of [[false,'cut',0x75251d],[true,'cut',0x75251d],[false,'ascend',0xffdc98]]){
        const accent=new DeathAccent({root,spec:{r:12}}, {subject:{id:0}},
          {rigid,accent:{kind,color,count:6,life:.9}},new Vector3(),0)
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
