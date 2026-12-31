// The simulated release is already public. The previous rendered pose can
// still be a fraction of a tick behind. Rebase an attachment's offset once
// at that release point, without borrowing another unit's later position.
import {point} from './brush.mjs'

function anchored(layer,id,socket,x,z) {
  if(!socket || !Number.isFinite(socket.x+socket.y+socket.z)) return
  const p=point(socket.x,socket.y,socket.z)
  const base=layer.actors.get(id)?.base?.position
  if(base && Number.isFinite(x) && Number.isFinite(z)) {
    p.x+=x-base.x
    p.z+=z-base.z
    if(layer.b.height)p.y+=layer.b.height(x,z)-layer.b.height(base.x,base.z)
  }
  return p
}

function contact(layer,id,x,z,tick) {
  if(id==null)return
  const fatal=layer.fatalAt?.(id,tick)
  if(fatal)return point(fatal.x,fatal.y,fatal.z)
  return anchored(layer,id,layer.impactPoint?.(id),x,z)
}

const guns=new Set(['snipe','penetrator','phaseGun','scatter','frag'])
const directed=new Set(['tongue','feedback','transfusion','tumour','dominate','symbiote'])
export function campaignAnchors(layer,f,shape) {
  const hit=f.phase==='hit',source=f.shooterId,target=f.targetId
  const shooter=source==null?undefined:layer.actors.get(source)
  const p=layer.b.floor(point(f.tx??f.x,0,f.ty??f.y),f.targetAir?62:1)
  const impact=contact(layer,target,f.tx,f.ty,f.tick)
  let start
  const launch=!hit && !!shooter && (guns.has(shape)||directed.has(shape))
  if(launch){
    const body=shooter.body
    // SCX, SC2 and a borrowed WC3 rig expose different socket sets.
    const socket=guns.has(shape) ? body?.muzzleWorld?.()??body?.castWorld?.() :
      body?.castWorld?.()??body?.muzzleWorld?.()
    start=anchored(layer,source,socket,f.x,f.y)
  } else if(hit && f.fromId!=null) {
    // Scatter starts at victim one. Symbiote fire starts at its host.
    start=contact(layer,f.fromId,f.x,f.y,f.tick)
  }
  start??=layer.b.floor(point(f.x,0,f.y),20+(hit?0:shooter?.flyLift??0))
  return {start,p,impact,shooter,launch}
}
