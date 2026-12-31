// PLACEHOLDER_WC3. The damage effects are separate TargetArt attachments,
// so the ordinary actor's Always/Stand CORN playback cannot trigger them.
import {PropertyBinding,Vector3} from 'three'
import {getObjectWorldMatrix} from '../../models/wc3/pose-cache.mjs'
import {pkbSample} from './pkb-actors.mjs'

const keys=prefix=>['large','small'].flatMap(size=>[0,1,2].map(
  i=>'damage-'+prefix+size+'buildingfire'+i))
const shared=keys('')
export const structureFireKeys={
  wc_human:shared,wc_orc:shared,wc_nightelf:keys('elf'),wc_undead:keys('undead'),
}
const mounts=new WeakMap()
const point=new Vector3(),facing=new Vector3()

// AbilitySkin supplies the small, medium and large attachment lists,
// but no HP breakpoints. These fractions are a presentation decision.
// A construction site's low initial health must never simulate damage.
export function damageStage(e) {
  if(!(e.maxHp>0) || !(e.hp>0) || (e.build??1)<1 || e.started===false || e.morphTarget ||
      e.hidden || e.ugcModel || e.ugcRawcode || e.heroView?.polymorph || (e.cloaked||e.burrowed) && !e.detected)return -1
  const fraction=e.hp/e.maxHp
  return fraction>.75 ? -1 : fraction>.5 ? 0 : fraction>.25 ? 1 : 2
}

function attachments(body,model,actorId) {
  const slots={}
  for(const [slot,points] of Object.entries(model.slots)){
    const choices=slots[slot]=[]
    for(const item of points){
      const name=PropertyBinding.sanitizeNodeName(item.name)
      let node=body.skeleton?.bones[item.joint]
      if(node?.name!==name)node=body.rig.getObjectByName(name)
      if(node)choices.push({node,gate:item.gate,seed:'fire:'+actorId+':'+item.joint})
    }
  }
  const result={model,slots,actorId}
  mounts.set(body.rig,result)
  return result
}

export function drawPkbStructures(player,actors,time) {
  const data=player.bindings?.structures
  if(!player.enabled || !data || !actors)return
  const b=player.bounds
  for(const {e,body,base} of actors.values()){
    const model=data.actors[body?.kind]
    if(!model || !e || body.dead || body.action==='birth' || !base?.visible ||
        !body.root?.visible || !body.rig?.visible)continue
    const stage=damageStage(e)
    if(stage<0)continue
    const pos=base.position
    if(b && (pos.x<b.x-180 || pos.x>b.x+b.w+180 || pos.z<b.y-180 || pos.z>b.y+b.h+180))continue
    let bound=mounts.get(body.rig)
    if(bound?.model!==model || bound.actorId!==e.id)bound=attachments(body,model,e.id)
    const clip=model.clips?.[body.active?.name]
    const ms=clip?Math.min(clip[1],clip[0]+Math.max(0,body.anim?.time??0)*1000):0
    for(const {slot,key} of data.fire[model.race][stage].slots){
      const choices=bound.slots[slot]
      if(!choices || !player.ready(key))continue
      for(const item of choices){
        if(!item.node.visible || item.gate && (!clip || pkbSample(item.gate,ms,time,0,1)<=0))continue
        const m=getObjectWorldMatrix(item.node).elements
        const scale=Math.hypot(m[0],m[1],m[2])
        if(!(scale>1e-5))continue
        point.set(m[12],m[13],m[14])
        facing.set(m[8],0,m[10])
        player.render(key,point,facing,time,Infinity,scale,item.seed)
        break
      }
    }
  }
}
