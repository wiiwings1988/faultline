// Ice portals in the source are destructables, not extra pathing rectangles.
// In a surveyed open passage, keep an opening around visible ground actors.
// Geometry, selection, the WPM and the fog-of-war rules stay independent.
import * as T from 'three'
import {float,positionWorld,uniform,vec2,smoothstep,max} from 'three/tsl'
import {D} from '../../../domain/shared.ts'
import {chainEnvMask,getEnvBaseOpacity,safeCloneEnvMaterial} from './tsl-material.mjs'

const cot=1/Math.tan(.7)
export const isGate=label=>/^(ITx[1-4]|ITw0|YSa1|ZSs1)_/.test(label)
export function unitWindow(p,terrain){
  if(!p||p.hp<=0||p.flying||p.resource||p.hidden||p.unselectable||D[p.kind]?.building)return
  const r=Math.max(12,Math.min(42,D[p.kind]?.r??14))
  const foot=terrain.heightAt(p.x,p.y)
  return {x:p.x,z:p.y-(foot+r*1.45)*cot,foot,r:r+11}
}

export function gateSight(material,items,terrain){
  const mat=safeCloneEnvMaterial(material)
  const windows=Array.from({length:8},()=>uniform(new T.Vector4(0,0,10000,1)))
  const ray=vec2(positionWorld.x,positionWorld.z.sub(positionWorld.y.mul(cot)))
  let cover=float(0)
  for(const center of windows){
    const q=ray.sub(center.xy).mul(vec2(1,.62)).length().div(center.w)
    const weight=smoothstep(.52,1.2,q).oneMinus().mul(smoothstep(0,6,positionWorld.y.sub(center.z)))
    cover=max(cover,weight)
  }
  // Ice remains visible through the feather. A hard disc or stippled
  // deletion would punch a dark, moving hole through the portal.
  mat.transparent=true
  mat.forceSinglePass=true
  // A fully covered pixel must not write depth: the Wisp's light and
  // other transparent attachments are drawn after the gate.
  chainEnvMask(mat,cover.lessThan(.84))
  mat.opacityNode=getEnvBaseOpacity(mat).mul(smoothstep(.02,.84,cover).oneMinus())
  mat.alphaTest=.015
  return {mat,update(poses){
    let i=0
    for(const p of poses){
      if(!p||p.resource||p.flying||D[p.kind]?.building)continue
      if(!items.some(item=>Math.abs(item.x-p.x)<250&&Math.abs(item.y-p.y)<360))continue
      const u=unitWindow(p,terrain)
      if(!u)continue
      windows[i++].value.set(u.x,u.z,u.foot,u.r)
      if(i===windows.length)break
    }
    while(i<windows.length)windows[i++].value.set(0,0,10000,1)
  }}
}
