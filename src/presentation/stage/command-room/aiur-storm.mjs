// Branches live in the same fixed sky frame as the painting. The camera
// can orbit past them and nearer aircraft occlude both the core and corona.
import * as T from 'three'
import {softLight} from './artanis-blade.mjs'

function fork(parent,glow,seed,reach){
  let state=seed
  const random=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296)
  const points=[],faces=[],colors=[]
  // Two coincident ridges per segment: a narrow white-blue centre inside
  // a much fainter blue fringe. Keep the width independent of lineWidth.
  function strike(x,y,dx,dy,steps,power){
    for(let i=0;i<steps;i++){
      const nx=x+dx+(random()-.5)*1.68,ny=y+dy+(random()-.5)*.96
      const inv=1/Math.hypot(nx-x,ny-y)
      const w=(1-i/steps*.9)*power
      for(const [size,r,g,b] of [[.16,.045,.21,.63],[.039,.94,1.85,3.35]]){
        const u=(ny-y)*inv*w*size,v=(x-nx)*inv*w*size
        const n=points.length/3
        points.push(x+u,y+v,0,x-u,y-v,0,nx-u,ny-v,0,nx+u,ny+v,0)
        faces.push(n,n+1,n+2,n,n+2,n+3)
        for(let k=0;k<4;k++)colors.push(r*w,g*w,b*w)
      }
      if(power===1&&(i===4||i===9||i===14)){
        strike(nx,ny,dx+(i===9?-1:1)*.82,dy*.51,6+Math.floor(random()*6),.48)
      }
      x=nx;y=ny
    }
  }
  strike(0,0,reach,-.92,20,1)
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setIndex(faces)
  const m=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,forceSinglePass:true,
    blending:T.AdditiveBlending,transparent:true,depthWrite:false,fog:false})
  const bolt=new T.Mesh(geo,m)
  bolt.renderOrder=3
  parent.add(bolt)
  const bloom=softLight(parent,glow,0x78aaff,33,22,0,2)
  return (x,y,age)=>{
    // A short return stroke, then a longer local glow in the cloud bank.
    const strength=Math.exp(-age*8)+.46*Math.exp(-Math.abs(age-.24)*17)
    bolt.position.set(x,y,1.2)
    bolt.visible=strength>.012
    m.opacity=strength
    bloom.position.set(x,y-1,1.5)
    bloom.material.opacity=.68*Math.exp(-age*3.8)+.19*strength
    bloom.visible=bloom.material.opacity>.008
    return strength
  }
}

export function lightning(parent,glow){
  const left=fork(parent,glow,37,.34)
  const right=fork(parent,glow,235,-.22)
  const caster=fork(parent,glow,187,-.13)
  const spark=softLight(parent,glow,0x60baff,18,13,.13,2)
  return (t,width,height,span)=>{
    // Keep flashes above the crest in the console's deeper sky as well as H.
    const top=Math.min(span*.405,88)
    const a=left(-.24*width,top,(t+11.5)%13)
    const b=right(.345*width,top*.91,(t+6.8)%13)
    const c=caster(-.357*width,.086*height,(t+2.7)%13)
    spark.position.set(-.357*width,.086*height,1.4)
    spark.material.opacity=.12+.05*Math.sin(t*2.7)+c*.57
    return Math.max(a,b,c)
  }
}
