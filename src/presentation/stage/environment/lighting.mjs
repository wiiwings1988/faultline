import * as T from 'three'
import {hasRelief} from '../../../domain/shared.ts'

/** One lighting rig for actors and both interchangeable scene implementations. */
export class Lighting {
  constructor(scene){
    this.scene=scene
    this.sky=new T.HemisphereLight(0xe8f2ff,0xb3a396,1.46)
    this.key=new T.DirectionalLight(0xffedd5,2.31)
    this.key.castShadow=true
    this.key.shadow.mapSize.set(2048,2048)
    Object.assign(this.key.shadow.camera,{left:-920,right:920,top:920,bottom:-920,near:30,far:3800})
    this.key.shadow.camera.updateProjectionMatrix()
    this.key.shadow.bias=-.00025
    this.key.shadow.normalBias=.82
    this.rim=new T.DirectionalLight(0xbadfff,1.2);this.rim.position.set(50,50,-100)
    this.front=new T.DirectionalLight(0xe5f0ff,.34);this.front.position.set(0,55,150)
    scene.add(this.sky,this.key,this.key.target,this.rim,this.front)
  }
  update(center,settings,flash=0,bounds){
    const x=Math.round(center.x/8)*8,z=Math.round(center.y/8)*8
    const storm=hasRelief(settings.map)
    const extent=storm&&bounds?Math.min(6350,Math.max(920,Math.max(bounds.w,bounds.h)*.68)):920
    const distance=extent/920
    if(this.key.shadow.camera.right!==extent){
      Object.assign(this.key.shadow.camera,{left:-extent,right:extent,top:extent,bottom:-extent,far:3800*distance})
      this.key.shadow.camera.updateProjectionMatrix()
    }
    this.key.shadow.bias=storm?-.000045:-.00025
    this.key.shadow.normalBias=storm?.24:.82
    this.key.position.set(x-860*distance,1450*distance,z-620*distance);this.key.target.position.set(x,0,z)
    const whitebox=settings.scene==='whitebox',snow=settings.weather==='snow',rain=settings.weather==='rain'
    this.scene.background=new T.Color(whitebox?0x8d969f:snow?0x75838e:rain?0x273844:0x596d76)
    this.sky.color.setHex(whitebox?0xe8f2ff:snow?0xd3e9ff:rain?0x819bad:0xa7c3db)
    this.sky.groundColor.setHex(whitebox?0xb3a396:0x66685c)
    this.sky.intensity=whitebox?1.46:rain?1.35:snow?1.65:1.45
    this.key.color.setHex(whitebox?0xffedd5:snow?0xfff4e7:rain?0xd9e8f2:0xffe1b9)
    this.key.intensity=(whitebox?2.31:rain?1.7:2.5)+flash*4.5
    this.rim.intensity=whitebox?1.2:rain?.55:.9
    this.front.intensity=whitebox?.34:.27
    if(flash>0)this.scene.background.lerp(new T.Color(0xc8e7ff),flash*.75)
  }
  dispose(){for(const n of [this.sky,this.key,this.key.target,this.rim,this.front])n.removeFromParent();this.key.shadow.dispose()}
}
