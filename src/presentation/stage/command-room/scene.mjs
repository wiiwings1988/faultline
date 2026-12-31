import * as T from 'three'
import {factions} from './units.mjs'
import {artanisOrigin} from './artanis.mjs'

const {sin,cos}=Math
const palettes={
  terran:{hemisphere:0xa5bdcf,floor:0x334c68,back:0xffbd7c,rim:0x84ceff,key:0xceebff,mist:0x101b2d,glint:0xffbb84},
  zerg:{hemisphere:0xafbff9,floor:0x653755,back:0xd9f3ff,rim:0x9eb9ff,key:0xc7c0ff,mist:0x161529,glint:0xffae4c},
  protoss:{hemisphere:0xb0c5ef,floor:0x57474c,back:0xffcc94,rim:0x89bcff,key:0xa3bbf6,mist:0x182234,glint:0x5cafff}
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
  // The work light also supplies a moving highlight on the hive's wet folds.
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
  return (race,t,order)=>{
    const pal=palettes[race]
    const bay=race==='terran'
    const hive=race==='zerg'
    rear.position.set(-28,46,-28)
    lamp.color.setHex(hive?0xe7edff:0xffebd5)
    lamp.intensity=hive?.28:bay?2.35:2.48
    sky.intensity=bay?.68:hive?.21:.42
    rear.intensity=bay?4.9:hive?3.35:3.17
    rim.intensity=bay?4:hive?2.13:1.7
    key.intensity=bay?1.38:hive?.61:.56
    if(race==='protoss'){
      // Warm opening on the right. Cool reflected sky on the braced arm.
      rear.position.set(36,36,-22)
      lamp.position.set(34,39,18)
      rim.position.set(-31,37,-13)
      key.position.set(-13,13,32)
    }else if(hive){
      lamp.position.set(-32+sin(.46*t)*4,24,9)
      key.position.set(-6,31,38)
      rim.position.set(21,28,-30)
    }else{
      lamp.position.set(-17+sin(.55*t)*3,39,31)
      key.position.set(24,26,40)
      rim.position.set(24,25,-19)
    }
    scene.fog.density=bay?.0038:.0024
    sky.color.setHex(pal.hemisphere);sky.groundColor.setHex(pal.floor)
    rear.color.setHex(pal.back);rim.color.setHex(pal.rim);key.color.setHex(pal.key)
    scene.fog.color.setHex(pal.mist)
    bounce.color.setHex(pal.glint)
    bounce.intensity=hive?3:bay?26:7+1.8*sin(t*1.47)
    if(hive)ignition.position.set(0,4,-13)
    else if(bay)ignition.position.set(.6,26.1,2.5)
    else ignition.position.set(-3,15.3,9.7).add(artanisOrigin)
    ignition.color.setHex(pal.glint)
    ignition.intensity=bay?16+6*order:hive?84+8*sin(t*2.6)+3*sin(t*5.9)+95*order:.25+.09*sin(1.47*t)+.3*order
  }
}

function dust(scene,makeSparkTexture,owned){
  const n=120,coords=new T.BufferAttribute(new Float32Array(n*3),3)
  const data=Array.from({length:n},()=>[(Math.random()-.5)*60,Math.random()*36,Math.random()*40-31,Math.random()*3.3+1])
  const texture=makeSparkTexture()
  owned.add(texture)
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',coords)
  const m=new T.PointsMaterial({map:texture,color:0xffad5e,size:.31,opacity:.79,transparent:true,depthWrite:false,blending:T.AdditiveBlending})
  const sparks=new T.Points(geo,m)
  sparks.frustumCulled=false;scene.add(sparks)
  return (race,t)=>{
    sparks.visible=race!=='protoss'
    if(!sparks.visible)return
    m.color.setHex(palettes[race].glint)
    m.size=race==='zerg'?.54:.35
    const speed=race==='terran'?1:.48
    for(let i=0;i<n;i++){
      const [x,y,z,v]=data[i]
      coords.setXYZ(i,x+sin(i+t*.9)*1.6,(y+t*v*speed)%36-1,z+.73*sin(t+i))
    }
    coords.needsUpdate=true
  }
}

export function createRooms(scene,library,art,resources,optics){
  const spaces={}
  scene.fog=new T.FogExp2(0x24262b,.0024)
  scene.environment=optics.environment
  scene.background=new T.Color(0x090a0c)
  for(const race of Object.keys(factions)) {
    spaces[race]=factions[race].createRoom(scene,library,art[race],resources.textureKits,resources.mixers)
  }
  const lamp=lights(scene),motes=dust(scene,optics.makeSparkTexture,resources.owned)
  let active
  return (race,t,attention,order,turn,camera)=>{
    const changed=active!==race
    if(changed){
      if(active)spaces[active].root.visible=false
      active=race
      scene.environment=race==='zerg'?library.finish.hive:optics.environment
      spaces[active].root.visible=true
    }
    spaces[race].update(t,attention,order,turn,camera)
    lamp(race,t,order)
    motes(race,t)
    return changed
  }
}
