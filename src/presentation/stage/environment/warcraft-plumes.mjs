// PLACEHOLDER_WC3. HD emitter textures, with world-space emission on the
// shared clock. The camera is orthographic, looking down at .70 radians.
import * as T from 'three'
import {landscapeAssets} from './wc3-scenery-index.mjs'

const tau=2*Math.PI
const frac=t=>t-Math.floor(t)
const random=t=>frac(Math.sin(t*29.741)*13683.351)
const up=Math.cos(.70),back=Math.sin(.70)
const white=[1,1,1],water=[.54,.88,1],foam=[.73,.94,1],fire=[1,.46,.09]
const flameHeight={LOth:23,LOtz:23,LObr:26,LObz:26,ZObz:28,ZOfp:16,GRfc:10}
const chimney=new Set(['CObl','LOwf','ZOfo','IWbg','ZWbg','LWw0','LOfl','LOlp','GOlc',...Object.keys(flameHeight)])
export function hasEmitter(id){return chimney.has(id)}

// Per-particle frames are independent, including overlapping geysers. A
// whole map uses two draw calls (pigment and light) rather than a sprite
// object for each particle.
class Quads{
  count=0
  constructor(root,map,pages,capacity,light){
    this.pages=pages
    const g=this.g=new T.BufferGeometry()
    for(const [id,n] of [['position',3],['color',4],['uv',2]]){
      g.setAttribute(id,new T.BufferAttribute(new Float32Array(capacity*4*n),n).setUsage(T.DynamicDrawUsage))
    }
    const index=[]
    for(let i=0;i<capacity*4;i+=4)index.push(i,i+1,i+2,i+2,i+1,i+3)
    g.setIndex(index)
    const mat=new T.MeshBasicMaterial({map,transparent:true,vertexColors:true,side:T.DoubleSide,depthWrite:false,
      toneMapped:false,blending:light?T.AdditiveBlending:T.NormalBlending})
    mat.forceSinglePass=true
    const m=this.mesh=new T.Mesh(g,mat)
    m.name='warcraft.ambient.'+(light?'light':'vapor')
    m.frustumCulled=false
    m.renderOrder=light?8:7
    m.visible=false
    root.add(m)
  }
  put(sheet,x,y,z,w,h,frame,tint,alpha,angle=0,flat=false){
    const {position,color,uv}=this.g.attributes
    if(alpha<.002||w<=0||this.count*4>=position.count)return
    const [panel,n,m]=this.pages[sheet],cell=Math.floor(frame)%(n*m)
    const col=cell%n,row=Math.floor(cell/n)
    const c=Math.cos(angle),s=Math.sin(angle),offset=4*this.count++
    const pad=1.5/512
    for(let i=0;i<4;i++){
      const j=offset+i,a=i&1,b=i>>1
      const dx=(a-.5)*w,dy=(b-.5)*h
      const X=dx*c-dy*s,H=dx*s+dy*c
      position.setXYZ(j,x+X,y+(flat?0:up*H),z-(flat?H:back*H))
      color.setXYZW(j,tint[0],tint[1],tint[2],alpha)
      uv.setXY(j,(panel%4+(col+a)/n+(1-2*a)*pad)/4,(Math.floor(panel/4)+(row+1-b)/m+(2*b-1)*pad)/2)
    }
  }
  flush(){
    this.mesh.visible=this.count>0
    this.g.setDrawRange(0,6*this.count)
    for(const attr of Object.values(this.g.attributes)){
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,this.count*4*attr.itemSize)
      if(this.count)attr.needsUpdate=true
    }
  }
  dispose(){this.mesh.removeFromParent();this.g.dispose();this.mesh.material.dispose()}
}

// Source blightdoodad.mdx PRE2: 3 births/s, six seconds, scale 0..60..80.
// This is a decorative source; it never creates a gameplay blight cell.
export function haze(time,seed,i,k){
  const phase=(time+seed)/6+i/18
  const age=frac(phase)
  const birth=seed+Math.floor(phase)*31+i*7.3
  const a=random(birth)*tau,d=(3+14*random(birth+1))*k
  return {age,x:Math.cos(a)*d,z:Math.sin(a)*d,
    diameter:2*.375*k*(age<.4?150*age:60+20*(age-.4)/.6),
    alpha:(age<.4?100-30*age/.4:70*(1-age)/.6)/255}
}

// The wall fountain has three superposed basins, whereas the ruin fountain
// has one round bowl. Endpoints are in the original mesh's local frame.
export function jetPoint(p,base,stream,t){
  let x,y,z
  if(p.kindId==='LOwf'){
    const tier=Math.floor(stream/3),lateral=stream%3-1
    const start=[13,26,41][tier],end=[24,43,68][tier]
    const high=[90,66,35][tier],low=[67,36,9][tier]
    x=start+(end-start)*t
    z=lateral*(tier===0?6:tier===1?14:23)*(1+t*.2)
    y=high+(low-high)*t*t+6*t*(1-t)
  }else{
    const a=tau*stream/6,r=8+19*t
    x=r*Math.cos(a); z=r*Math.sin(a); y=32+14*t-32*t*t
  }
  const c=Math.cos(p.angle),s=Math.sin(p.angle)
  return [p.x+c*x*p.scaleX+s*z*p.scaleY,base+y*p.scaleZ,p.y-s*x*p.scaleX+c*z*p.scaleY]
}

export async function loadPlumes(root,sites,loader,relief){
  if(!sites.length||!landscapeAssets.atmosphere)return
  const {url,pages}=(await loader.loadModule(landscapeAssets.atmosphere)).default
  const tex=await new T.TextureLoader().loadAsync(url)
  tex.flipY=false
  tex.minFilter=T.LinearFilter
  tex.generateMipmaps=false
  const pigment=new Quads(root,tex,pages,4096,false)
  const light=new Quads(root,tex,pages,4096,true)
  const emitters=sites.map(p=>{
    const {x,y:z,kindId:id}=p
    const base=relief.heightAt(x,z)
    const wet=id==='IWbg'||id==='ZWbg'||id==='LWw0'
    return {p,id,x,z,base,surface:wet?relief.waterHeightAt(x,z):base,seed:random(x+z*19)*211}
  })
  const warm=[1,.38,.065],shadow=[.015,.017,.012]
  function update(time,camera,wind){
    light.count=pigment.count=0
    const bounds=camera.bounds()
    for(const {x,z,p,id,base,surface,seed} of emitters){
      if(x<bounds.x-190||x>bounds.x+bounds.w+190||z<bounds.y-160||z>bounds.y+bounds.h+320)continue
      if(p.pkbOwned)continue
      const k=p.scale,t=time+seed
      const flow=wind?.sample(time,[x,z])
      const vx=(flow?.x??0)*(flow?.gust??0),vz=(flow?.z??0)*(flow?.gust??0)
      if(id==='CObl'){
        for(let i=0;i<18;i++){
          const {x:dx,z:dz,age,diameter:r,alpha}=haze(time,seed,i,k)
          const px=x+dx+vx*age*12,pz=z+dz+vz*age*12
          const lift=relief.heightAt(px,pz)+(3+7*age)*k
          const tint=[.14+.24*age,.62-.32*age,.12+.16*age]
          pigment.put('mist',px,lift,pz,1.16*r,.64*r,0,tint,alpha*.72,i*3.2+age*.8)
        }
      }else if(id==='LOwf'||id==='ZOfo'){
        const wall=id==='LOwf'
        for(let i=0;i<(wall?9:6);i++){
          for(let j=0;j<18;j++){
            const u=frac(t*1.45+j/18+i*.17)
            const [a,b,c]=jetPoint(p,base,i,u)
            const r=1.8+u+random(i+j)
            light.put('glow',a,b,c,r*1.5,r*2.75,0,water,.46)
          }
          const [a,b,c]=jetPoint(p,base,i,1),u=frac(t*2+i*.17)
          pigment.put('spray',a,b+1,c,11+u*9,7+u*6,i,foam,.64*(1-u))
          light.put('ring',a,b+.65,c,u*21,u*21,0,water,.74*(1-u),0,true)
        }
      }else if(id==='IWbg'||id==='ZWbg'||id==='LWw0'){
        const fall=id==='LWw0'
        const px=fall?x+40*Math.cos(p.angle):x,pz=fall?z-40*Math.sin(p.angle):z
        const py=fall?relief.waterHeightAt(px,pz):surface
        const r=fall?40:id==='IWbg'?22.5:11.25
        for(let i=0;i<(fall?4:12);i++){
          const a=seed+i*2.4,u=frac(t/(fall?1.3:3)+i/12)
          const dx=r*Math.cos(a)*.45,dz=r*Math.sin(a)*.45
          if(fall||id==='IWbg')pigment.put('smoke',px+dx+vx*u*14,py+u*u*39+2,pz+dz+vz*u*14,
            (12+u*34)*k,(13+u*44)*k,64*u,foam,(fall?.18:.35)*Math.sin(Math.PI*u),a+u)
          if(fall)continue
          const age=frac(t/1.5+i/6)
          if(i<6)light.put('ring',x+dx,py+.58,z+dz,5+age*23,5+age*23,0,water,1-age,0,true)
          light.put('bubble',x+dx*.45,py+.5+age*7,z+dz*.45,(3+age*4)*k,(3+age*4)*k,i,foam,.84*(1-age))
        }
      }else if(id==='LOfl'){
        for(let i=0;i<6;i++){
          const a=t*(.7+i*.098)+i*2.4
          const px=x+Math.sin(a*3)*9,py=base+8+Math.sin(a*5)*4,pz=z+Math.cos(a*4)*10
          pigment.put('glow',px,py,pz,4,2.6,0,shadow,.99,a)
          pigment.put('glow',px,py+.5,pz,2.2*Math.abs(Math.sin(a*50)),1,0,white,.67,a)
        }
      }else if(id==='GOlc'){
        const f=.48+.28*Math.sin(t*1.3)
        light.put('glow',x,base+.65,z,68*k,48*k,0,[.34,.74,1],f,seed,true)
      }else{
        const lamp=id==='LOlp',pit=id==='GRfc'
        const py=base+(lamp?77:flameHeight[id])*p.scaleZ
        const size=k*(pit?2.1:1),pulse=.82+.09*Math.sin(t*17)+.08*Math.sin(t*7.1)
        light.put('glow',x,py+4,z,43*size,42*size,0,fire,pulse*.77)
        if(!lamp){
          for(let i=0;i<3;i++){
            const u=frac(t*(.54+i*.086)+i*.361)
            light.put('flame',x+vx*size*3,py+size*(6+i*1.3),z+vz*size*3,
              36*size,46*size,64*u,white,pulse*1.45)
            const age=frac(t*.73+i*.47)
            pigment.put('smoke',x+vx*age*20,py+size*(7+age*32),z+vz*age*20,
              size*(14+age*17),size*(17+age*19),age*64,[.46,.44,.4],.46*Math.sin(Math.PI*age),i+age)
            light.put('ember',x+Math.sin(seed+i*2)*age*7+vx*age*9,py+size*(2+age*34),z+vz*age*9,
              4,6,age*8,white,1-age)
          }
        }
        light.put('glow',x,base+.78,z,92*size,82*size,0,warm,.26*pulse,0,true)
      }
    }
    pigment.flush();light.flush()
  }
  return {update,dispose(){pigment.dispose();light.dispose();tex.dispose()}}
}
