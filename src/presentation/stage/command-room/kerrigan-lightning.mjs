// The breach's local storm. All times are in seconds on the command-room
// clock. The leader, return stroke, cloud light and terrain share one event.
import * as T from 'three'
import {dot,positionGeometry,uniform,vec3} from 'three/tsl'

const {abs,exp,min,sin,cos}=Math
const {smoothstep}=T.MathUtils

function stream(seed){
  let state=seed
  return ()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296)
}

// Split the air path in three dimensions. Displace long segments more than
// short ones; the endpoints of every fork remain on the parent channel.
function fracture(a,b,depth,random,out){
  if(!depth){out.push(b);return}
  const k=a.distanceTo(b)
  const p=a.clone().lerp(b,.39+.22*random())
  p.x+=(random()-.5)*k*.43
  p.y+=(random()-.5)*k*.135
  p.z+=(random()-.5)*k*.22
  fracture(a,p,depth-1,random,out)
  fracture(p,b,depth-1,random,out)
}

// Bake a small family of channels into one mesh. A graded cross-section
// keeps the white filament and the violet corona aligned at every kink.
// The ordered triangles let the leader actually descend to the ridge.
function channels(parent){
  const xyz=[],rgb=[],faces=[],paths=[]
  const section=[
    [-1,0,0,0],[-.42,.038,.063,.24],[-.15,.21,.41,1.15],
    [-.061,2.2,3.3,5.4],[.061,2.2,3.3,5.4],[.15,.21,.41,1.15],
    [.42,.038,.063,.24],[1,0,0,0],
  ]
  for(let i=0;i<8;i++){
    const random=stream(9551+i*971)
    const side=i%2?1:-1,depth=-23-4*random()
    const start=new T.Vector3(side*(5.65+4.6*random()),34+3.8*random(),depth-9)
    const end=new T.Vector3(side*(5.3+3.65*random()),0,depth)
    const segments=[]
    function channel(a,b,subdivisions,power,offset,span){
      const points=[a],stride=section.length
      fracture(a,b,subdivisions,random,points)
      for(let j=0;j<points.length;j++){
        const t=j/(points.length-1),p=points[j]
        const prev=points[Math.max(0,j-1)],next=points[min(j+1,points.length-1)]
        const dx=next.x-prev.x,dy=next.y-prev.y
        const taper=power===1?1-.22*t:1-t*.97
        const w=.51*power*taper*(.83+.29*random())/Math.max(.001,Math.hypot(dx,dy))
        const row=xyz.length/3
        for(const [u,r,g,blue] of section){
          xyz.push(p.x+dy*u*w,p.y-dx*u*w,p.z)
          const gain=power*Math.sqrt(taper)
          rgb.push(r*gain,g*gain,blue*gain)
        }
        if(j)segments.push({row,progress:offset+t*span,stride})
      }
      return points
    }
    const main=channel(start,end,6,1,0,1)
    for(const index of [8,16,23,32,43,51]){
      const p=main[index],sign=random()<.5?-1:1
      const q=p.clone().add(new T.Vector3(sign*(1.6+random()*4),-min(p.y*.85,2.3+random()*7),random()*3-1.5))
      const branch=channel(p,q,4,.46,index/64,.25)
      if(index<40){
        const r=branch[7], tip=r.clone().add(new T.Vector3(-sign*(1+random()*1.7),-1.5-2*random(),1))
        channel(r,tip,3,.26,index/64+.11,.14)
      }
    }
    const first=faces.length,counts=[]
    segments.sort((a,b)=>a.progress-b.progress)
    for(const {row,progress,stride} of segments){
      for(let j=1;j<stride;j++){
        const k=row+j
        faces.push(k-stride-1,k-stride,k-1,k-1,k-stride,k)
      }
      counts.push({at:progress,count:faces.length-first})
    }
    paths.push({first,counts,start,end,side})
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  g.setIndex(faces)
  const m=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,
    side:T.DoubleSide,blending:T.AdditiveBlending,fog:false,forceSinglePass:true,opacity:0})
  const mesh=new T.Mesh(g,m)
  mesh.name='Breach • branching lightning'
  mesh.renderOrder=1
  parent.add(mesh)
  return {mesh,paths}
}

export function createLightning(root,ridgeHeight,skyRadius){
  const storm=new T.Group()
  storm.name='Breach • electrical storm'
  root.add(storm)
  const {mesh,paths}=channels(storm)
  // Keep lights attached at zero intensity between events so a strike never
  // changes the set of lights in the PBR shader or allocates a shadow map.
  const skyKey=new T.DirectionalLight(0xb8d5ff,0)
  skyKey.target.position.set(0,14,0)
  const impact=new T.PointLight(0x93bdff,0,39,1.6)
  storm.add(skyKey,skyKey.target,impact)
  const cloud=uniform(new T.Vector3()),energy=uniform(0)
  const delta=positionGeometry.sub(cloud).div(vec3(24,14,24))
  const radiance=dot(delta,delta).negate().exp().mul(energy)
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  const random=stream(52631)
  const source=new T.Vector3(),foot=new T.Vector3()
  let path,previous,next=0,started=-Infinity,scale=1,echo=0,echoTime=0
  function strike(t,camera){
    const prior=path
    do { path=paths[Math.floor(random()*paths.length)] } while(path===prior)
    started=t
    next=t+5.7+5.1*random()
    scale=.83+.17*random()
    echo=random()<.63?.35+.18*random():0
    echoTime=.19+.09*random()
    // Select an open lane beside the face once at birth. The path stays
    // anchored in the world if the player continues to orbit during the flash.
    const yaw=Math.atan2(camera.position.x,camera.position.z)
    storm.rotation.y=yaw
    const s=sin(yaw),c=cos(yaw),{start,end,side}=path
    foot.set(c*end.x+s*end.z,0,c*end.z-s*end.x)
    const floor=ridgeHeight(foot.x,foot.z)
    mesh.position.y=floor-.24
    impact.position.set(end.x,floor+3.75,end.z)
    skyKey.position.set(side*19,46,12)
    // Intersect the camera-to-cloud ray with the same cylindrical sky used
    // by the swarm. The glow remains in place as the viewpoint changes.
    source.set(c*start.x+s*start.z,start.y+mesh.position.y,c*start.z-s*start.x)
    const eye=camera.position
    source.sub(eye)
    const a=source.x**2+source.z**2,b=eye.x*source.x+eye.z*source.z
    const d=eye.x**2+eye.z**2-skyRadius**2
    cloud.value.copy(eye).addScaledVector(source,(Math.sqrt(b*b-a*d)-b)/a)
  }
  function update(t,camera){
    if(previous===undefined||t<previous||t-previous>.5){
      // Offscreen prewarm and a return from another faction must not replay
      // skipped discharges or leave light from an earlier visit behind.
      next=t+2.2+random()*1.1
      started=-Infinity
    }
    previous=t
    if(t>=next)strike(t,camera)
    const age=t-started
    if(age>=1.12){
      mesh.visible=t===0
      mesh.material.opacity=energy.value=skyKey.intensity=impact.intensity=0
      return
    }
    const calm=reduced?.matches
    const fall=calm?.24:.092
    const reach=smoothstep(age,0,fall)
    const since=Math.max(0,age-fall)
    const returnStroke=calm?0:echo*exp(-abs(since-echoTime)*20)
    const flash=scale*(calm?.24:1)*min(1,reach*exp(-since*(calm?4.2:8.5))+returnStroke)
    const haze=scale*(calm?.25:1)*reach*exp(-since*3.95)
    const count=path.counts.findLast(part=>part.at<=reach)?.count??0
    mesh.geometry.setDrawRange(path.first,count)
    mesh.visible=count>0&&flash>.006
    mesh.material.opacity=flash
    energy.value=flash*.72+haze*.88
    skyKey.intensity=flash*2.68+haze*.61
    impact.intensity=440*flash*smoothstep(reach,.75,1)
  }
  return {radiance,update}
}
