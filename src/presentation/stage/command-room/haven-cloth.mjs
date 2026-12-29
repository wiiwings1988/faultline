// Tapered locks share the hood's moving temples and the original side
// hair joints. World-space drag bends fixed-length links progressively.
import * as T from 'three'
import {robePanels} from './haven-silk.mjs'

const {sin,cos,PI}=Math
const {smoothstep}=T.MathUtils
const front=new T.Vector3(0,0,1), up=new T.Vector3(0,1,0)
const noise=i=>T.MathUtils.euclideanModulo(sin(i*12.794)*9191.39,1)

function hairVolume(scene,root,wind) {
  const head=root.getObjectByName('hd_anim_bind_jnt')
  const strands=[],indices=[],colors=[]
  const steps=19,sides=5
  for(const sign of [-1,1]) {
    const lock=root.getObjectByName((sign<0?'R':'L')+'_hair_01_bind_jnt')
    // Twelve broad locks with a highlighted ridge, plus finer ends beside
    // them. Start at different heights so the wind opens a fan, not a rope.
    for(let i=0;i<36;i++){
      const start=colors.length/3
      const bundle=Math.floor(i/3),fine=i%3!==0
      const seed=sign*3+bundle*7.41
      const r=noise(i+sign*42),high=bundle%3!==0
      const anchor=high?head:lock
      const origin=high
        ? new T.Vector3(sign*(1.36+.46*r),.86+.83*sin(seed),.49+.94*noise(bundle))
        : new T.Vector3(sign*(.24+.37*r),.58*cos(seed),.67+.43*sin(seed))
      const width=fine ? .027+r*.037:.134+.08*r
      const length=(high?5.35:4.6)+1.22*sin(seed*.75)+1.32*r
      strands.push({sign,origin,anchor,seed:seed+r*.48,width,length,high})
      const gold=new T.Color([0xf4c574,0xffe6ac,0xc18c48,0xffeba9,0xefd8a0][i%5])
      for(let j=0;j<=steps;j++)for(let k=0;k<sides;k++){
        const f=j/steps
        const tone=(.43+.65*smoothstep(f,0,.38))*(.78+.2*cos(2*PI*k/sides))
        colors.push(gold.r*tone,gold.g*tone,gold.b*tone)
        if(j===steps)continue
        const a=start+j*sides+k,b=start+j*sides+(k+1)%sides
        indices.push(a,b,a+sides,b,b+sides,a+sides)
      }
    }
  }
  const geo=new T.BufferGeometry()
  const pos=new T.BufferAttribute(new Float32Array(colors.length),3).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position',pos)
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setIndex(indices)
  const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.45,side:T.DoubleSide}))
  mesh.castShadow=mesh.receiveShadow=true
  mesh.frustumCulled=false
  scene.add(mesh)
  const q=new T.Quaternion(),p=new T.Vector3(),tangent=new T.Vector3()
  const across=new T.Vector3(),normal=new T.Vector3(),v=new T.Vector3()
  const flow=Array.from({length:steps+1},()=>({x:0,z:0}))
  return t=>{
    root.getWorldQuaternion(q)
    const crosswind=front.clone().applyQuaternion(q).z
    for (let j=0;j<=steps;j++)flow[j]=wind(t-.43*j/steps)
    let index=0
    for(const {sign,origin,anchor,seed,width,length,high} of strands){
      anchor.localToWorld(p.copy(origin))
      const free=smoothstep(-sign*crosswind,-.42,.7)
      // Windward locks fall past the cheek before turning downwind.
      const reach=length*(.77+.31*free)
      for(let j=0;j<=steps;j++){
        const f=j/steps, breeze=flow[j], drag=smoothstep(f,.01,.7-.46*free)
        const wave=sin(3.73*t+seed-7.9*f)+.39*sin(6.4*t-13*f+seed*.61)
        tangent.set(sign*(.64+.28*sin(seed)), -.96+.38*free,.74+.19*cos(seed)).applyQuaternion(q)
        tangent.x+=breeze.x*(.32*free+drag*1.42)
        tangent.y+=drag*(.34+.62*wave-.47*breeze.x+(high ? .19:0)+.25*cos(seed*3))-.34*f*f
        tangent.z+=drag*(breeze.z+.31*sin(seed+2.55*t-6*f))
        tangent.normalize()
        if(j)p.addScaledVector(tangent,reach/steps)
        if(j===0)across.crossVectors(tangent,Math.abs(tangent.z)>.94?up:front).normalize()
        else across.addScaledVector(tangent,-across.dot(tangent)).normalize()
        normal.crossVectors(tangent,across)
        const r=width*(1-.992*f**1.28)*(.74+.26*sin(f*PI))
        for(let k=0;k<sides;k++){
          const a=2*k*PI/sides+seed*.15+1.7*f
          v.copy(p).addScaledVector(across,r*cos(a)).addScaledVector(normal,.64*r*sin(a))
          pos.setXYZ(index++,v.x,v.y,v.z)
        }
      }
    }
    pos.needsUpdate=true
    geo.computeVertexNormals()
  }
}

export function windblownCloth(scene,rig,get,wind) {
  const flyaways=hairVolume(scene,rig.root,wind)
  const silk=robePanels(scene,rig.root,wind)
  const joints=[]
  for(const mesh of rig.meshes) {
    if(mesh.name.includes('cape_geo'))mesh.material.side=T.DoubleSide
  }
  rig.root.traverse(bone=>{
    const id=/^([LRMB])_(hair|cape|skirt)(?:_([ABC]))?_0([1-3])_bind_jnt$/.exec(bone.name)
    if(!id||!bone.isBone)return
    const [,side,kind,panel,num]=id
    const link=Number(num), mid=side==='M', hair=kind==='hair', cape=kind==='cape'
    const gains=hair ? [.084,.176,.25] : cape ? (mid?[.046,.087]:[.174,.228,.202])
      : panel==='C' ? [.038,.11] : side==='B' ? [.07,.16,.23] : [.043,.12,.19]
    joints.push({bone:get(bone.name),side,hair,cape,gain:gains[link-1],
      delay:hair ? .054*link:.108*(link+(cape&&!mid?2:0)),
      phase:(side==='R'?1.35:0)+link*.9+(panel==='B' ? .54:0)})
  })
  const axis=new T.Vector3(),local=new T.Quaternion(),rotation=new T.Quaternion()
  const lateral=new T.Vector3()
  return t=>{
    rig.root.getWorldQuaternion(local)
    lateral.set(1,0,0).applyQuaternion(local)
    for(const {bone,side,hair,cape,delay,gain,phase} of joints){
      const time=t-delay,w=wind(time)
      const beat=sin(time*(hair?5.3:3.6)-phase)+.43*sin(time*7.3-1.6*phase)
      const outward=(w.x*lateral.x+w.z*lateral.z)*(side==='R'?-1:1)
      // The skirt opens on the lee side. Limit the inward fold at the
      // windward leg, while the long back panel remains free to billow.
      const free=hair||cape||side==='B' ? 1 : .24+.76*smoothstep(outward,-.3,.6)
      axis.set(-w.z+(cape ? .38:.04)*beat,beat*(hair ? .1:.25),w.x).normalize()
      bone.parent.getWorldQuaternion(local).invert()
      axis.applyQuaternion(local)
      const pressure=Math.max(.16,Math.hypot(w.x,w.z)+beat*(hair ? .19:.31))
      bone.quaternion.premultiply(rotation.setFromAxisAngle(axis,gain*free*pressure))
    }
    silk(t)
    flyaways(t)
  }
}
