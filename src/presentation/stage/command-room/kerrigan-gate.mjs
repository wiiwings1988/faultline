// Two bent, unmarked steel leaves. Coordinates run outwards from each hand
// along the door face. The black organic sickles are separate moving meshes.
import * as T from 'three'
import {fracturedLeaf} from './kerrigan-fracture.mjs'
import {clawScars} from './kerrigan-claws.mjs'
import {bindGrip} from './kerrigan-grip.mjs'

const {sin,cos}=Math
const {smoothstep}=T.MathUtils

// One inset in the unbroken steel between the palm and the torn wiring.
function recess(door,[x,dy,z],w,h,depth,material){
  const cut=Math.min(.18,h*.22)
  const corners=[[cut,0],[w-cut,0],[w,cut],[w,h-cut],[w-cut,h],[cut,h],[0,h-cut],[0,cut]]
  const shape=new T.Shape(corners.map(([x,y])=>new T.Vector2(x,y)))
  const g=new T.ExtrudeGeometry(shape,{depth,bevelSegments:1,bevelSize:.048,bevelThickness:.044})
  const box=new T.Mesh(g,material)
  box.position.set(x,dy-h/2,z-depth*.37)
  box.receiveShadow=true
  door.add(box)
  return new T.Vector3(x+w*.5,dy,box.position.z+depth+.05)
}

function signals(door,anchor,high,seal){
  // In the original framing only the lower hand has a bank of blue slits.
  const count=high?1:3,w=high?.72:1.48,h=high?.24:.61
  const glass=seal.clone()
  glass.roughness=.32
  glass.emissive.setHex(0x137799)
  const pos=recess(door,anchor,w,h,.19,glass)
  const lamp=new T.MeshBasicMaterial({color:0x61d7ff,fog:false})
  const strips=new T.InstancedMesh(new T.BoxGeometry(w*.72,.056,.037),lamp,count)
  const tr=new T.Matrix4()
  for(let j=0;j<count;j++)strips.setMatrixAt(j,tr.makeTranslation(0,(j-(count-1)*.5)*.133,0))
  strips.position.copy(pos)
  door.add(strips)
  return level=>{
    lamp.color.setRGB(.036*level,.82*level,1.76*level)
    glass.emissiveIntensity=.28*level
  }
}

// Bake several short, branching blue-white paths per fault. Each pass
// keeps its roots fixed on the steel. Only the channel in the air flickers.
function discharge(door,sites,random){
  const xyz=[],rgb=[],faces=[],ranges=[]
  const bands=[[-1,0,0,0],[-.43,.016,.15,.42],[-.095,1.85,3.8,5.4],
    [.095,1.85,3.8,5.4],[.43,.016,.15,.42],[1,0,0,0]]
  let seed=212
  const noise=()=>random(seed++)-.5
  function path(a,b,steps,radius,power){
    const axis=b.clone().sub(a)
    const across=new T.Vector3(-axis.y,axis.x,0).normalize()
    let fork
    for(let j=0;j<=steps;j++){
      const t=j/steps,bow=sin(Math.PI*t)
      const p=a.clone().lerp(b,t).addScaledVector(across,(.29*noise()+.07*sin(t*19))*bow)
      p.z+=(.67+.32*noise())*bow*power
      if(j===5)fork=p
      for(const [offset,r,g,blue] of bands){
        const d=offset*radius*(.66+.34*bow)
        xyz.push(p.x+d*across.x,p.y+d*across.y,p.z)
        rgb.push(r*power,g*power,blue*power)
      }
      if(j)for(let i=1;i<bands.length;i++){
        const k=xyz.length/3-bands.length+i,l=k-bands.length
        faces.push(l-1,l,k,k,k-1,l-1)
      }
    }
    return fork
  }
  for(const [a,b] of sites){
    for(let i=0;i<4;i++){
      const start=faces.length
      const fork=path(a,b,13,.205,1)
      const tip=b.clone().add(new T.Vector3(.31+noise(),.84*noise(),.13))
      path(fork,tip,7,.086,.48)
      ranges.push([start,faces.length-start])
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  g.setIndex(faces)
  const arc=new T.Mesh(g,new T.MeshBasicMaterial({
    vertexColors:true,transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    side:T.DoubleSide,forceSinglePass:true,fog:false,
  }))
  arc.name='Breach • current across torn plate'
  arc.renderOrder=3
  door.add(arc)
  return (site,age,voltage)=>{
    arc.visible=voltage>.028
    if(!arc.visible)return
    g.setDrawRange(...ranges[4*site+Math.floor(age*24)%4])
    arc.material.opacity=voltage
  }
}

function failure(door,{leads,rips},high,seal){
  const ends=leads.map(p=>new T.Vector3(...p))
  const splice=ends[0].clone().lerp(ends[1],.5)
  splice.x-=.91
  splice.z=Math.max(ends[0].z,ends[1].z)+.74
  for(const [i,end] of ends.entries()){
    const d=i===0?-1:1
    const lead=new T.CatmullRomCurve3([
      end,end.clone().add(new T.Vector3(-.13,-.09*d,.19)),
      splice.clone().add(new T.Vector3(.28,.17*d,.035)),
      splice.clone().add(new T.Vector3(0,.047*d,0))])
    const wire=new T.Mesh(new T.TubeGeometry(lead,12,.05,7,false),seal)
    door.add(wire)
  }
  const sites=rips.map(row=>row.map(p=>new T.Vector3(...p)))
  sites[2][0]=splice
  // Share the light and falling steel pool across both hand tears and the wire.
  const arc=new T.PointLight(0x85d8ff,0,5.15,1.6)
  const weld=new T.Mesh(new T.SphereGeometry(.069,8,6),new T.MeshBasicMaterial({color:0xb1eeff}))
  door.add(arc,weld)
  const n=31
  const flecks=new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,fog:false,
  }),n)
  flecks.name='Breach • hot steel'
  flecks.frustumCulled=false
  flecks.renderOrder=4
  flecks.instanceMatrix.setUsage(T.DynamicDrawUsage)
  flecks.setColorAt(0,new T.Color(0))
  flecks.instanceColor.setUsage(T.DynamicDrawUsage)
  door.add(flecks)
  const tr=new T.Object3D(),v=new T.Vector3(),axis=new T.Vector3(0,1,0),color=new T.Color()
  const seed=high?17:83
  const random=i=>T.MathUtils.euclideanModulo(47325.12*sin(i*13.183+seed),1)
  const channel=discharge(door,sites,random)
  const sparks=Array.from({length:n},(_,i)=>({
    delay:.27*random(i),life:.29+.6*random(i+32),size:.012+.023*random(i+64),
    vx:-6.8+9.4*random(i+96),vy:-2+7.5*random(i+128),vz:1.2+4.6*random(i+160),
  }))
  return (age,cycle,calm)=>{
    const current=!calm&&age>=0&&age<1.19
    const site=(cycle+(high?2:0))%sites.length
    const source=sites[site][0]
    const voltage=current?Math.exp(-age*7.8)+.63*Math.exp(-Math.abs(age-.214)*19):0
    channel(site,age,voltage)
    arc.position.copy(source)
    arc.position.z+=.66
    arc.intensity=13.4*voltage
    weld.position.copy(source)
    weld.visible=voltage>.045
    weld.material.color.setRGB(2.8*voltage,5*voltage,7*voltage)
    flecks.visible=current
    if(!flecks.visible)return
    let count=0
    const kick=.73+.36*random(cycle+143),lift=1.36*random(cycle+183)-.68
    for(const s of sparks){
      const a=age-s.delay
      if(a<0||a>=s.life)continue
      const k=a/s.life,hot=1-smoothstep(k,.12,1)
      const dx=s.vx*kick,dy=s.vy+lift
      tr.position.copy(source)
      tr.position.x+=dx*a
      tr.position.y+=dy*a-10.8*a*a
      tr.position.z+=s.vz*a+.063
      v.set(dx,dy-21.6*a,s.vz)
      tr.scale.set(s.size,v.length()*.019*(1-.45*k),s.size)
      tr.quaternion.setFromUnitVectors(axis,v.normalize())
      tr.updateMatrix()
      flecks.setMatrixAt(count,tr.matrix)
      color.setRGB(3.7*hot,(.22+1.63*hot)*hot,(.04+hot**6)*hot)
      flecks.setColorAt(count++,color)
    }
    flecks.count=count
    flecks.instanceMatrix.needsUpdate=true
    flecks.instanceColor.needsUpdate=true
  }
}

function leaf(parent,rig,side,steel,seal,edge){
  const high=side<0,hand=high?21.5:19.35
  const door=new T.Group()
  door.name=high?'Blast door • left steel leaf':'Blast door • right steel leaf'
  const opened=high?8.23:8.51
  door.position.set(side*opened,hand,high?1.62:-3.19)
  // Pivot at the palm. Both inner edges converge overhead and spread
  // towards the floor, with the higher left leaf raked a little farther.
  door.rotation.set(0,-side*.066,side*(high?.243:.221),'YXZ')
  door.scale.x=side
  parent.add(door)
  door.updateWorldMatrix(true,false)
  const grip=bindGrip(rig,door,side)
  const parts=fracturedLeaf(side,clawScars(grip.contacts,high))
  const slab=new T.Mesh(parts.plate,steel),cuts=new T.Mesh(parts.edge,edge)
  slab.receiveShadow=slab.castShadow=cuts.receiveShadow=cuts.castShadow=true
  door.add(slab,cuts)
  grip.seat(slab)
  const signal=signals(door,parts.signal,high,seal)
  const shortCircuit=failure(door,parts,high,seal)
  return (t,ageInRoom,load,calm)=>{
    // Metal gives in two stages, with a short recoil. Once open, neither
    // leaf follows the vertical breathing cycle of the body.
    const pull=ageInRoom-(high?0:.09)
    const give=.31*smoothstep(pull,.21,.67)+.69*smoothstep(pull,.69,.97)
    const recoil=.054*smoothstep(pull,.86,.99)*(1-smoothstep(pull,1.01,1.26))
    door.position.x=side*(opened+(calm?0:recoil-(high?.49:.43)*(1-give)))
    door.updateWorldMatrix(true,false)
    grip.hold(load)
    // Stagger the two faults. Failed relays briefly interrupt the lamps
    // during a burst, then they settle back to their faint standby current.
    const period=high?3.86:4.31
    const time=ageInRoom+period-(high?.87:1.12),cycle=Math.floor(time/period)
    const age=time%period
    const base=high?.22:.69
    const loss=calm?0:.89*(1-smoothstep(age,.14,.56))
    const level=base*(1-loss)*(calm?1:.84+.16*cos(2.2*t+side)+.17*sin(4.9*t+side))
    signal(level)
    shortCircuit(age,cycle,calm)
  }
}

export function createGate(root,rig,{map}){
  const steel=new T.MeshPhysicalMaterial({
    map,vertexColors:true,metalness:.76,roughness:.42,envMapIntensity:.39,
    bumpMap:map,bumpScale:.035,clearcoat:.12,clearcoatRoughness:.36,
  })
  const seal=new T.MeshStandardMaterial({color:0x131b24,roughness:.57,metalness:.43,envMapIntensity:.19})
  const edge=new T.MeshStandardMaterial({color:0xa8b6c1,vertexColors:true,roughness:.34,metalness:.72,envMapIntensity:.58})
  const leaves=[-1,1].map(s=>leaf(root,rig,s,steel,seal,edge))
  return (t,ageInRoom,load,calm)=>{
    for(const update of leaves)update(t,ageInRoom,load,calm)
  }
}
