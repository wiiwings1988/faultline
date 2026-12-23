// PLACEHOLDER_SC2. All three actors are private to the command room.
import * as T from 'three'
import {firebat} from './firebat.mjs'
import {hydralisk} from './hydralisk.mjs'
import {zealot} from './zealot.mjs'

export const factions={
  terran:  {unit:'火蝠',height:24.1,yaw:-.26,create:firebat},
  zerg:    {unit:'刺蛇',height:23.9,yaw:.58,create:hydralisk},
  protoss: {unit:'狂热者',height:23.2,yaw:-.39,create:zealot},
}

export function createUnit(library,race,computeLiveSkinnedBounds,mixers){
  const spec=factions[race]
  const actor=spec.create(library[race],mixers,library.finish)
  const {root}=actor,group=new T.Group(),mount=new T.Group()
  group.add(mount);mount.add(root)
  root.traverse(n=>{
    if(!n.isMesh)return
    const m=n.material=actor.coat(n)
    n.frustumCulled=false
    for(const key of ['map','normalMap','metalnessMap','roughnessMap','emissiveMap'])if(m[key])m[key].anisotropy=4
    n.castShadow=n.receiveShadow=!m.transparent
  })
  actor.pose(0,0,0)
  const box=computeLiveSkinnedBounds(root)
  if(!box||box.isEmpty())throw Error('无法读取'+spec.unit+'的站姿')
  const center=box.getCenter(new T.Vector3())
  const scale=spec.height/(box.max.y-box.min.y)
  mount.scale.setScalar(scale)
  mount.position.set(-center.x*scale,-box.min.y*scale,-center.z*scale*(race==='zerg'?.58:1))
  function update(t,attention,attack,turn){
    actor.pose(race==='terran'?t:t*.97,attention,attack)
    group.rotation.y=spec.yaw+turn+attack*.22
    if(race==='protoss'){
      group.position.x=-.65
    }else{
      group.rotation.z=-(.034*attack+.013*attention)
      group.position.x=.28*attention+1.28*attack-(race==='zerg'?.94:0)
    }
  }
  return {group,update}
}
