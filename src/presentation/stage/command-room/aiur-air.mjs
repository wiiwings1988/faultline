// PLACEHOLDER_SC2. Ambient flight above Aiur, sampled on the shared room clock.
import * as T from 'three'
import {clone as cloneRig} from 'three/addons/utils/SkeletonUtils.js'
import {softLight} from './artanis-blade.mjs'

const {sin,PI}=Math
const between=(low,high)=>low+(high-low)*Math.random()
const up=new T.Vector3(0,1,0),zero=new T.Vector3()
const look=new T.Matrix4()
const routes={
  phoenix:{depth:65,duration:7.2},
  tempest:{depth:78,duration:8.65},
  swarm:{depth:54,duration:8.4},
}

function prepare(root,kind){
  root.traverse(mesh=>{
    if(!mesh.isMesh)return
    mesh.frustumCulled=!mesh.isSkinnedMesh
    mesh.castShadow=mesh.receiveShadow=false
    const m=mesh.material
    m.envMapIntensity=.29
    if(m.userData.sc2Additive){
      m.blending=T.AdditiveBlending
      m.depthWrite=false
      m.opacity=.42
    }
    if(kind==='swarm'){
      m.color.setRGB(1.36,.61,.48)
      m.emissive.setRGB(1,.28,.09)
      m.emissiveIntensity=1.35
      m.side=T.DoubleSide
    }else{
      m.emissiveIntensity=1.72
    }
  })
}

// Keep the wingbeats at their own cadence when speeding up the flight paths.
function flightRig(asset,clip,phase,mixers){
  const model=cloneRig(asset.scene)
  const mixer=new T.AnimationMixer(model)
  mixers.push(mixer)
  const travel=mixer.clipAction(T.AnimationClip.findByName(asset.animations,clip)).play()
  return {model,sample(t){
    travel.time=(t*(1.16+.039*phase)+phase)%travel.getClip().duration
    mixer.update(0)
  }}
}

// Draw once per pass. Individual spacing and climb stay constant across
// frames, viewport changes and camera drags. This clock is local to the lobby.
function nextPass(t,swarm,wing,flagship,previous){
  // Allow a second formation of the same faction, never a long streak.
  const repeat=!!previous&&!previous.repeat&&Math.random()<.32
  const zerg=previous ? (repeat ? previous.zerg : !previous.zerg) : Math.random()<.5
  const count=1+Math.floor(Math.random()*4)
  const members=(zerg?swarm:wing).slice(0,count)
  if(!zerg&&(count>wing.length||(count>1&&Math.random()<.4))){
    members[count-1]=flagship
  }
  const rate=between(1.7,2.05)
  const spread=between(.046,.074)*(Math.random()<.5?-1:1)
  let start=t,end=t
  const flights=members.map((craft,i)=>{
    if(i)start+=between(.24,.55)
    const duration=routes[craft.kind].duration/rate
    end=Math.max(end,start+duration)
    const level=[0,1,-1,.45][i]*spread+between(-.009,.009)
    return {craft,start,duration,level}
  })
  return {
    zerg,repeat,flights,end,next:end+between(2.2,5.2),
    direction:Math.random()<.5?-1:1,altitude:between(.225,.335),
    slope:between(-.074,.074),arc:between(-.016,.024),depth:between(-4,4),
  }
}

// Projected X is monotonic even when the pass dives or climbs.
function path(out,kind,i,u,pass,level,gate,extent){
  const arc=sin(PI*u)
  const z=routes[kind].depth+pass.depth+i*1.6+pass.slope*(u-.5)*110-3.6*arc
  const x=pass.direction*(2*u-1)*extent
  const lane=Math.min(.54,pass.altitude*gate)
  const rise=(level+pass.slope*(u-.5)+pass.arc*arc)*Math.min(1,gate*.8)
  const bob=kind==='swarm'?.44*sin(5*PI*u+i):0
  return out.set(x*z,(lane+rise)*z+bob,-z)
}

function flyer(space,kind,i,rig,size){
  const body=new T.Group()
  body.add(rig.model)
  body.scale.setScalar(size)
  space.add(body)
  const tangent=new T.Vector3()
  return {body,kind,fly(t,u,pass,level,gate,extent){
    body.visible=true
    path(body.position,kind,i,u,pass,level,gate,extent)
    path(tangent,kind,i,u+.004,pass,level,gate,extent).sub(body.position)
    body.quaternion.setFromRotationMatrix(look.lookAt(tangent,zero,up))
    const bank=kind==='tempest'?.11:.28+.20*sin(2*PI*u+.5*i)
    body.rotateZ(pass.direction*bank)
    rig.sample?.(t)
  }}
}

export function aiurFlights(root,library,mixers,glow,eye,restView){
  const space=new T.Group()
  space.name='Aiur flyovers'
  space.position.copy(eye)
  space.quaternion.copy(restView)
  root.add(space)
  const {mutalisk,tempest}=library.air
  const phoenix=library.ruins.scene.getObjectByName('Phoenix')
  prepare(mutalisk.scene,'swarm')
  prepare(tempest.scene,'tempest')
  prepare(phoenix,'phoenix')

  const swarm=Array.from({length:4},(_,i)=>flyer(space,'swarm',i,
    flightRig(mutalisk,'Walk',i*.73,mixers),i===0?1.64:1.31))
  const wing=[phoenix,phoenix.clone(),phoenix.clone()].map((model,i)=>{
    for(const side of [-1,1]){
      const light=softLight(model,glow,0x48baff,.56,.42,.9,2)
      light.position.set(side*.41,.18,-.55)
    }
    return flyer(space,'phoenix',i,{model},i===0?2.55:2.28)
  })
  const flagship=flyer(space,'tempest',0,flightRig(tempest,'Walk 02',0,mixers),2.53)
  const all=[...wing,flagship,...swarm]
  let pass,last=-1
  return (t,gate,camera)=>{
    // Restart at the edge on room entry. H toggles use the same timeline.
    if(!pass||t<last||t-last>.35)pass=nextPass(t,swarm,wing,flagship)
    else if(t>=pass.next)pass=nextPass(pass.next,swarm,wing,flagship,pass)
    last=t
    for(const craft of all)craft.body.visible=false
    if(t>=pass.end)return
    // The lobby's left viewport ends at twice the optical centre; in H the
    // whole buffer is visible. Give the wingtips clearance at both ends.
    const view=camera.view
    const center=view?.enabled ? .5-view.offsetX/view.fullWidth : .5
    const extent=gate*camera.aspect*center+.15
    for(const {craft,start,duration,level} of pass.flights){
      const u=(t-start)/duration
      if(u>=0&&u<1)craft.fly(t,u,pass,level,gate,extent)
    }
  }
}
