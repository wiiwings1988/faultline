import * as T from 'three'
import {durations} from './actor.mjs'

// 40 Hz includes the quarter-second burst and every fifth-second boundary.
export const sampleRate=40
export function keyframes(actor){
 const channels=[]
 actor.pose(0)
 for(const node of actor.bones){
  for(const field of ['position','quaternion','scale']){
   channels.push({node,field,rest:node[field].toArray()})
  }
 }
 const clips=[]
 for(const [name,duration] of Object.entries(durations)){
  const times=Array.from({length:sampleRate*duration+1},(_,i)=>i/sampleRate)
  const records=channels.map(channel=>({...channel,values:[]}))
  for(const t of times){
   actor.pose(t,name)
   for(const {node,field,values} of records)values.push(...node[field].toArray())
  }
  const tracks=[]
  for(const {node,field,rest,values:v} of records){
   const rotate=field==='quaternion',size=rest.length
   if(rotate)for(let i=4;i<v.length;i+=4){
    let dot=0
    for(let k=0;k<4;k++)dot+=v[i+k]*v[i+k-4]
    if(dot<0)for(let k=0;k<4;k++)v[i+k]*=-1
   }
   // A raised arm held still for the whole clip still needs a track.
   if(v.every((x,i)=>Math.abs(x-rest[i%size])<1e-8))continue
   const fixed=v.every((x,i)=>Math.abs(x-v[i%size])<1e-8)
   const Track=rotate?T.QuaternionKeyframeTrack:T.VectorKeyframeTrack
   const target=node.uuid+'.'+field
   tracks.push(fixed?new Track(target,[0,duration],[...v.slice(0,size),...v.slice(0,size)]):new Track(target,times,v))
  }
  clips.push(new T.AnimationClip(name,duration,tracks))
 }
 actor.pose(0)
 return clips
}
