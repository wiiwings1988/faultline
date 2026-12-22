import * as T from 'three'
import {LobbyHangarDeck} from '../lobby-hangar-deck.mjs'
import {createUnit,factions} from './units.mjs'
import {createEntrance} from './entrance.mjs'
import {createPad} from './pad.mjs'
import {createBases} from './bases.mjs'
import {createFlights} from './flight.mjs'
import {furnish} from './interior.mjs'

const {sin,cos,PI}=Math
const {smoothstep:step}=T.MathUtils
const palettes={
  terran:{hemisphere:0xa5bdcf,floor:0x645245,back:0xffb570,rim:0x84caff,key:0xc3deff,mist:0x172025,glint:0xff9b4a},
  zerg:{hemisphere:0xd196dc,floor:0x94334b,back:0xff712a,rim:0xffb855,key:0xf4ccef,mist:0x311633,glint:0xff7723},
  protoss:{hemisphere:0xb8dbff,floor:0x5d6f92,back:0x88dcff,rim:0xffca62,key:0xffebcd,mist:0x192b4e,glint:0x5cdbff}
}

function lights(scene){
  const sky=new T.HemisphereLight(0xb4c8d7,0x684739,1.19)
  scene.add(sky)
  function beam(x,y,z,intensity){
    const l=new T.DirectionalLight(0xffffff,intensity)
    l.position.set(x,y,z)
    l.target.position.set(0,10,0)
    scene.add(l,l.target)
    return l
  }
  const rear=beam(-28,46,-28,3.02)
  rear.castShadow=true
  rear.shadow.mapSize.set(2048,2048)
  Object.assign(rear.shadow.camera,{left:-26,right:26,top:28,bottom:-23,near:6,far:140})
  rear.shadow.camera.updateProjectionMatrix()
  rear.shadow.bias=-.00026;rear.shadow.normalBias=.024
  const rim=beam(24,32,-22,2.16),key=beam(16,32,48,1.56)
  // The forward work light shares the room's clock, including during
  // prewarm. Hide it in the other rooms to keep their light/shadow variants.
  const lamp=beam(-22,37,24,1.12)
  lamp.color.setHex(0xffebd5)
  lamp.target.position.y=13
  lamp.castShadow=true
  lamp.shadow.mapSize.set(2048,2048)
  lamp.shadow.normalBias=.026
  lamp.shadow.bias=-.00015
  Object.assign(lamp.shadow.camera,{left:-17,right:17,bottom:-17,top:17,near:3,far:74})
  lamp.shadow.camera.updateProjectionMatrix()
  const bounce=new T.PointLight(0xffffff,60,51,1.59)
  const ignition=new T.PointLight(0xffffff,90,40,1.54)
  bounce.position.set(-12,10,6)
  scene.add(bounce,ignition)
  return (race,p,t,order)=>{
    const pal=palettes[race]
    const bay=race==='terran'
    lamp.visible=bay
    if(bay)lamp.position.x=-22+sin(.55*t)*3
    sky.intensity=bay?.63:1.19
    rear.intensity=bay?3.65:3.02
    rim.intensity=bay?3.1:2.16
    key.intensity=bay?.69:1.56
    if(bay){
      key.position.set(26,20,43)
      rim.position.set(25,18,-24)
    }else{
      key.position.set(16,32,48)
      rim.position.set(24,32,-22)
    }
    scene.fog.density=bay?.0038:.0024
    sky.color.setHex(pal.hemisphere);sky.groundColor.setHex(pal.floor)
    rear.color.setHex(pal.back);rim.color.setHex(pal.rim);key.color.setHex(pal.key)
    scene.fog.color.setHex(pal.mist)
    bounce.color.setHex(pal.glint)
    bounce.intensity=107+23*sin(t*2.1)+2.8*cos(t*12)
    ignition.position.set(3,1+p*18,7)
    ignition.color.setHex(pal.glint)
    ignition.intensity=24+310*sin(p*PI)**2+125*order
  }
}

function dust(scene,makeSparkTexture,owned){
  const n=120,coords=new T.BufferAttribute(new Float32Array(n*3),3)
  const data=Array.from({length:n},()=>[(Math.random()-.5)*60,Math.random()*36,Math.random()*40-31,Math.random()*3.3+1])
  const texture=makeSparkTexture()
  const neutral=document.createElement('canvas')
  neutral.width=neutral.height=48
  const c=neutral.getContext('2d'),r=c.createRadialGradient(24,24,0,24,24,24)
  r.addColorStop(0,'white');r.addColorStop(.2,'#ffffffcb');r.addColorStop(.46,'#ffffff33');r.addColorStop(1,'#ffffff00')
  c.fillStyle=r;c.fillRect(0,0,48,48)
  const pearl=new T.CanvasTexture(neutral)
  owned.add(texture);owned.add(pearl)
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',coords)
  const m=new T.PointsMaterial({map:texture,color:0xffad5e,size:.31,opacity:.79,transparent:true,depthWrite:false,blending:T.AdditiveBlending})
  const sparks=new T.Points(geo,m)
  sparks.frustumCulled=false;scene.add(sparks)
  return (race,t)=>{
    m.map=race==='protoss'?pearl:texture
    m.color.setHex(palettes[race].glint)
    m.size=race==='zerg'?.54:.35
    const speed=race==='terran'?1:race==='zerg'?.48:.23
    for(let i=0;i<n;i++){
      const [x,y,z,v]=data[i]
      coords.setXYZ(i,x+sin(i+t*.9)*1.6,(y+t*v*speed)%36-1,z+.73*sin(t+i))
    }
    coords.needsUpdate=true
  }
}

function contact(){
  const c=document.createElement('canvas')
  c.width=c.height=128
  const g=c.getContext('2d')
  const m=g.createRadialGradient(64,64,4,64,64,64)
  m.addColorStop(0,'#010305fa');m.addColorStop(.44,'#020406ab');m.addColorStop(1,'#02030600')
  g.fillStyle=m;g.fillRect(0,0,128,128)
  const mesh=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({
    map:new T.CanvasTexture(c),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}))
  mesh.rotation.x=-PI/2;mesh.position.y=.949
  return mesh
}

function bay(scene,library,race,art,resources,optics){
  const base=createBases(scene,race,resources.textureKits)
  const {root}=base
  const room=furnish(root,race,art)
  let hangar
  if(race==='terran'){
    const deck=new LobbyHangarDeck()
    deck.ensureBuilt(4,resources.textureKits)
    root.add(deck.stationaryRoot,deck.rotaryRoot)
    const pad=createPad(root,0,deck.turntableMat)
    const fly=createFlights(root,library.ship,resources.mixers)
    hangar=(t,p,camera)=>{
      deck.update(t,camera.position);fly(t);pad.update(race,p,t)
    }
  }
  const unit=createUnit(library,race,optics.computeLiveSkinnedBounds,resources.mixers)
  const support=new T.Group()
  support.position.y=.88
  support.add(unit.group)
  root.add(support)
  const ao=contact()
  root.add(ao)
  ao.scale.set(race==='zerg'?20:17,race==='zerg'?16:13,1)
  const hands=[]
  if(race==='protoss'){
    for(const label of ['Bone_Hand_L','Bone_Hand_R']){
      const bone=unit.group.getObjectByName(label)
      if(!bone)continue
      const light=new T.PointLight(0x40e5ff,7,5,1.8)
      const star=new T.Sprite(new T.SpriteMaterial({color:0x67efff,transparent:true,opacity:.65,blending:T.AdditiveBlending,depthWrite:false}))
      const plate=document.createElement('canvas')
      plate.width=plate.height=64
      const ctx=plate.getContext('2d'),mask=ctx.createRadialGradient(32,32,0,32,32,32)
      for(const [u,c] of [[0,'#fff'],[.12,'#fffffff0'],[.33,'#ffffff55'],[1,'#ffffff00']])mask.addColorStop(u,c)
      ctx.fillStyle=mask;ctx.fillRect(0,0,64,64)
      star.material.map=new T.CanvasTexture(plate)
      root.add(light,star)
      hands.push({bone,light,star})
    }
  }
  root.visible=false
  return {root,update(t,p,attention,order,turn,camera){
    room(t,p,order)
    hangar?.(t,p,camera)
    base.update(t,p)
    unit.update(t,p,attention,order,turn,.88)
    ao.material.opacity=step(p,.19,.78)*(race==='protoss'?.4:.76)
    hands.forEach(({bone,light,star},i)=>{
      const glow=step(p,.58,.81)*(.72+.21*sin(t*2.4+i)+order)
      bone.getWorldPosition(light.position)
      star.position.copy(light.position)
      star.scale.setScalar(3.9*glow)
      light.intensity=7.3*glow
    })
  }}
}

export function createRooms(scene,library,art,resources,optics){
  const spaces={}
  scene.fog=new T.FogExp2(0x24262b,.0024)
  scene.environment=optics.environment
  scene.background=art.exterior
  for(const race of Object.keys(factions)) {
    spaces[race]=bay(scene,library,race,art[race],resources,optics)
  }
  const fxRoot=new T.Group()
  fxRoot.position.y=.88
  scene.add(fxRoot)
  const entrance=createEntrance(fxRoot,0)
  const lamp=lights(scene),motes=dust(scene,optics.makeSparkTexture,resources.owned)
  let active
  return (race,t,p,attention,order,turn,camera)=>{
    if(active!==race){
      if(active)spaces[active].root.visible=false
      active=race
      spaces[active].root.visible=true
    }
    spaces[race].update(t,p,attention,order,turn,camera)
    entrance.update(race,p,t,factions[race].height)
    lamp(race,p,t,order)
    motes(race,t)
  }
}
