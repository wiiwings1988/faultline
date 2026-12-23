import * as T from 'three'
import {hasRelief} from '../../../domain/shared.ts'
import {syncStageLights} from './tsl-material.mjs'

// Restrained per-biome sky/ground/key tints so units & buildings inherit
// ambient colour from the active ground without distorting red/blue team paint.
const BIOME_LIGHTS = Object.freeze({
  volcanic: {sky: 0x9aa4b4, ground: 0x5c3e35, key: 0xffd5a6, rim: 0xb2c6de, keyMul: 0.96, skyMul: 0.92},
  desert:   {sky: 0xa2cae8, ground: 0x8e6b46, key: 0xffe3b0, rim: 0xc2e2ff, keyMul: 1.05, skyMul: 1.02},
  twilight: {sky: 0x7b92c6, ground: 0x454a6c, key: 0xdce4ff, rim: 0x9cb8ff, keyMul: 0.90, skyMul: 0.94},
  glacier:  {sky: 0xc4e2fc, ground: 0x8ea3b8, key: 0xfff4e5, rim: 0xcde8ff, keyMul: 1.02, skyMul: 1.12},
  jungle:   {sky: 0xa4c8dc, ground: 0x566447, key: 0xffe5ba, rim: 0xb6dfc9, keyMul: 1.00, skyMul: 0.98},
  badlands: {sky: 0xaac4d8, ground: 0x77634f, key: 0xffe1b5, rim: 0xbcd6ea, keyMul: 1.02, skyMul: 1.00},
  orbital:  {sky: 0x8eabca, ground: 0x4c5664, key: 0xeaf1ff, rim: 0xa4cbff, keyMul: 0.98, skyMul: 0.96},
  facility: {sky: 0x94acc4, ground: 0x414d5e, key: 0xe4efff, rim: 0xa2c2e4, keyMul: 0.94, skyMul: 0.98},
})

const tmpBlend = new T.Color()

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
    const storm=hasRelief(settings.map)
    // Fit the shadow frustum tightly to the active camera viewport (quantized in
    // 32-unit steps) so zoomed-in and normal combat views keep crisp shadow texels
    // instead of wasting 2048² resolution off-screen.
    const rawExtent=bounds
      ? Math.min(5400,Math.max(460,Math.max(bounds.w,bounds.h)*.56+110))
      : 920
    const extent=Math.ceil(rawExtent/32)*32
    const distance=Math.max(1,extent/920)
    if(this.key.shadow.camera.right!==extent){
      Object.assign(this.key.shadow.camera,{left:-extent,right:extent,top:extent,bottom:-extent,far:3800*distance})
      this.key.shadow.camera.updateProjectionMatrix()
    }
    // Snap light target to proportional world steps to prevent panning shadow shimmer.
    const snap=Math.max(2,Math.round((extent*2)/2048)*2)
    const x=Math.round(center.x/snap)*snap,z=Math.round(center.y/snap)*snap
    const scaleRatio=extent/920
    this.key.shadow.bias=storm?-.000045*Math.max(.75,scaleRatio):-.00018*Math.max(.6,scaleRatio)
    this.key.shadow.normalBias=(storm?.24:.68)*Math.max(.55,scaleRatio)
    this.key.position.set(x-860*distance,1450*distance,z-620*distance);this.key.target.position.set(x,0,z)
    const whitebox=settings.scene==='whitebox',snow=settings.weather==='snow',rain=settings.weather==='rain',sand=settings.weather==='sand'
    this.scene.background=null
    const biome=!whitebox?BIOME_LIGHTS[settings.style]:null
    this.sky.color.setHex(whitebox?0xe8f2ff:(biome?.sky??0xa7c3db))
    this.sky.groundColor.setHex(whitebox?0xb3a396:(biome?.ground??0x66685c))
    this.key.color.setHex(whitebox?0xffedd5:(biome?.key??0xffe1b9))
    this.rim.color.setHex(whitebox?0xbadfff:(biome?.rim??0xbadfff))
    if(!whitebox){
      if(snow){
        this.sky.color.lerp(tmpBlend.setHex(0xd3e9ff),.58)
        this.sky.groundColor.lerp(tmpBlend.setHex(0x95aac0),.62)
        this.key.color.lerp(tmpBlend.setHex(0xfff4e7),.50)
      }else if(rain){
        this.sky.color.lerp(tmpBlend.setHex(0x819bad),.68)
        this.sky.groundColor.multiplyScalar(.82)
        this.key.color.lerp(tmpBlend.setHex(0xd9e8f2),.70)
      }else if(sand){
        this.sky.color.lerp(tmpBlend.setHex(0xcab08c),.48)
        this.sky.groundColor.lerp(tmpBlend.setHex(0x8b6742),.55)
        this.key.color.lerp(tmpBlend.setHex(0xffd7a0),.50)
      }
    }
    const skyMul=biome?.skyMul??1,keyMul=biome?.keyMul??1
    this.sky.intensity=whitebox?1.46:(rain?1.35:snow?1.62:1.42)*skyMul
    this.key.intensity=(whitebox?2.31:(rain?1.70:2.46)*keyMul)+flash*4.5
    this.rim.intensity=whitebox?1.2:rain?.55:.88
    this.front.intensity=whitebox?.34:.27
    if(settings.map==='lab'&&settings.labLight==='dusk'){
      this.key.position.set(x+1310*distance,760*distance,z-780*distance)
      this.key.color.setHex(0xffaf78)
      this.key.intensity=2.35+flash*4.5
      this.sky.color.setHex(0x94acdf)
      this.sky.intensity=1.06
      this.rim.intensity=.66
    }else if(settings.map==='lab'&&settings.labLight==='cloud'){
      this.sky.color.setHex(0xbdd3e3)
      this.sky.intensity=1.92
      this.key.color.setHex(0xd9e9f6)
      this.key.intensity=.74+flash*4.5
      this.rim.intensity=.38
    }
    syncStageLights(this)
  }
  dispose(){for(const n of [this.sky,this.key,this.key.target,this.rim,this.front])n.removeFromParent();this.key.shadow.dispose()}
}
