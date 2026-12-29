import * as T from 'three'
import {daylightDirection,fieldDaylight} from './daylight.mjs'
import {hasRelief} from '../../../domain/shared.ts'
import {syncStageLights} from './tsl-material.mjs'

// Art control for clear exteriors. Zero restores the previous diffuse and film balance.
const CLEAR_EXTERIOR_SHADE=1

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
const tmpBaseSky = new T.Color()
const tmpBaseGround = new T.Color()
const tmpBaseKey = new T.Color()
const tmpSkyAcc = new T.Color()
const tmpGroundAcc = new T.Color()
const tmpKeyAcc = new T.Color()
const tmpIndSky = new T.Color()
const tmpIndGround = new T.Color()
const tmpIndKey = new T.Color()
const tmpIndRim = new T.Color()

/** One lighting rig for actors and both interchangeable scene implementations. */
export class Lighting {
  constructor(scene){
    this.scene=scene
    this.direction=new T.Vector3()
    this.duskGlow=0
    this.moonlight=0
    this.baseEnvironmentIntensity=scene.environmentIntensity??1
    this.sky=new T.HemisphereLight(0xe8f2ff,0xb3a396,1.46)
    this.key=new T.DirectionalLight(0xffedd5,2.31)
    this.key.castShadow=true
    this.key.shadow.autoUpdate=false
    this.key.shadow.needsUpdate=true
    this.key.shadow.mapSize.set(2048,2048)
    Object.assign(this.key.shadow.camera,{left:-920,right:920,top:920,bottom:-920,near:30,far:3800})
    this.key.shadow.camera.updateProjectionMatrix()
    this.key.shadow.bias=-.00025
    this.key.shadow.normalBias=.82
    this.rim=new T.DirectionalLight(0xbadfff,1.2);this.rim.position.set(50,50,-100)
    this.front=new T.DirectionalLight(0xe5f0ff,.34);this.front.position.set(0,55,150)
    scene.add(this.sky,this.key,this.key.target,this.rim,this.front)
  }
  setShadowQuality(profile){
    if(!profile)return
    const enabled=profile.shadows!==false
    this.key.castShadow=enabled
    const size=Math.max(256,Math.round(Number(profile.shadowMapSize)||2048))
    if(this.key.shadow.mapSize.x!==size||this.key.shadow.mapSize.y!==size){
      if(this.key.shadow.map){
        this.key.shadow.map.dispose()
        this.key.shadow.map=null
      }
      this.key.shadow.mapSize.set(size,size)
    }
    if(enabled)this.key.shadow.needsUpdate=true
  }
  update(center,settings,flash=0,bounds,overview=false,cycle=0){
    if(typeof overview==='number'||(overview&&typeof overview==='object')){cycle=overview;overview=false}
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
    const mapRes=this.key.shadow.mapSize.x||2048
    const snap=Math.max(2,Math.round((extent*2)/mapRes)*2)
    const x=Math.round(center.x/snap)*snap,z=Math.round(center.y/snap)*snap
    const scaleRatio=extent/920
    this.key.shadow.bias=storm?-.000045*Math.max(.75,scaleRatio):-.00018*Math.max(.6,scaleRatio)
    this.key.shadow.normalBias=(storm?.24:.68)*Math.max(.55,scaleRatio)
    this.key.position.set(x-860*distance,1450*distance,z-620*distance);this.key.target.position.set(x,0,z)
    const whitebox=settings.scene==='whitebox'
    const blend=settings.weatherBlend
    const wRain=whitebox?0:(blend?blend.weights.rain:(settings.weather==='rain'?1:0))
    const wSnow=whitebox?0:(blend?blend.weights.snow:(settings.weather==='snow'?1:0))
    const wSand=whitebox?0:(blend?blend.weights.sand:(settings.weather==='sand'?1:0))
    const wClear=Math.max(0,1-wRain-wSnow-wSand)
    this.scene.background=null
    const biome=!whitebox?BIOME_LIGHTS[settings.style]:null
    this.sky.color.setHex(whitebox?0xe8f2ff:(biome?.sky??0xa7c3db))
    this.sky.groundColor.setHex(whitebox?0xb3a396:(biome?.ground??0x66685c))
    this.key.color.setHex(whitebox?0xffedd5:(biome?.key??0xffe1b9))
    this.rim.color.setHex(whitebox?0xbadfff:(biome?.rim??0xbadfff))
    this.front.color.setHex(0xe5f0ff)
    if(!whitebox&&(wRain>0||wSnow>0||wSand>0)){
      // Scale the temporary colour only. The base colours are reused by
      // every contributing weather front during a transition.
      tmpBaseSky.copy(this.sky.color)
      tmpBaseGround.copy(this.sky.groundColor)
      tmpBaseKey.copy(this.key.color)
      tmpSkyAcc.copy(tmpBaseSky).multiplyScalar(wClear)
      tmpGroundAcc.copy(tmpBaseGround).multiplyScalar(wClear)
      tmpKeyAcc.copy(tmpBaseKey).multiplyScalar(wClear)
      if(wSnow>0){
        tmpSkyAcc.add(tmpBlend.copy(tmpBaseSky).lerp(this.sky.color.setHex(0xd3e9ff),.58).multiplyScalar(wSnow))
        tmpGroundAcc.add(tmpBlend.copy(tmpBaseGround).lerp(this.sky.groundColor.setHex(0x95aac0),.62).multiplyScalar(wSnow))
        tmpKeyAcc.add(tmpBlend.copy(tmpBaseKey).lerp(this.key.color.setHex(0xfff4e7),.50).multiplyScalar(wSnow))
      }
      if(wRain>0){
        tmpSkyAcc.add(tmpBlend.copy(tmpBaseSky).lerp(this.sky.color.setHex(0x819bad),.68).multiplyScalar(wRain))
        tmpGroundAcc.add(tmpBlend.copy(tmpBaseGround).multiplyScalar(.82*wRain))
        tmpKeyAcc.add(tmpBlend.copy(tmpBaseKey).lerp(this.key.color.setHex(0xd9e8f2),.70).multiplyScalar(wRain))
      }
      if(wSand>0){
        tmpSkyAcc.add(tmpBlend.copy(tmpBaseSky).lerp(this.sky.color.setHex(0xcab08c),.48).multiplyScalar(wSand))
        tmpGroundAcc.add(tmpBlend.copy(tmpBaseGround).lerp(this.sky.groundColor.setHex(0x8b6742),.55).multiplyScalar(wSand))
        tmpKeyAcc.add(tmpBlend.copy(tmpBaseKey).lerp(this.key.color.setHex(0xffd7a0),.50).multiplyScalar(wSand))
      }
      this.sky.color.copy(tmpSkyAcc)
      this.sky.groundColor.copy(tmpGroundAcc)
      this.key.color.copy(tmpKeyAcc)
    }
    const skyMul=biome?.skyMul??1,keyMul=biome?.keyMul??1
    this.sky.intensity=whitebox?1.46:(1.42*(wClear+wSand)+1.35*wRain+1.62*wSnow)*skyMul
    this.key.intensity=(whitebox?2.31:(2.46*(1-wRain)+1.70*wRain)*keyMul)+flash*4.5
    this.rim.intensity=whitebox?1.2:(.88*(1-wRain)+.55*wRain)
    this.front.intensity=whitebox?.34:.27
    if(!whitebox&&settings.map==='storm'&&settings.style==='road'){
      const indWeight=T.MathUtils.clamp(1-wSnow-wSand,0,1)
      if(indWeight>.001){
        // Retain silhouette light for the army as the cloud deck cuts the sun.
        // Never drive lightning or the wind from the precipitation amount.
        const rainAmt=blend?blend.rain:(settings.weather==='rain'?(settings.intensity??.75):0)
        const r=T.MathUtils.clamp(rainAmt,0,1)
        const cloud=.44*r+.56*T.MathUtils.smoothstep(r,0,1)
        tmpIndKey.setHex(0xffe3c5).lerp(tmpBlend.setHex(0xb1d4e6),cloud)
        tmpIndSky.setHex(0xc1d3e5).lerp(tmpBlend.setHex(0x88a8b8),cloud)
        tmpIndGround.setHex(0x998072).lerp(tmpBlend.setHex(0x504940),cloud)
        tmpIndRim.setHex(0xcbe0ef).lerp(tmpBlend.setHex(0xa3d4e4),cloud)
        this.key.color.lerp(tmpIndKey,indWeight)
        this.key.intensity+=(2.94-2.32*cloud+flash*4.5-this.key.intensity)*indWeight
        this.sky.color.lerp(tmpIndSky,indWeight)
        this.sky.groundColor.lerp(tmpIndGround,indWeight)
        this.sky.intensity+=(1.5-.71*cloud-this.sky.intensity)*indWeight
        this.rim.color.lerp(tmpIndRim,indWeight)
        this.rim.intensity+=(.83-.13*cloud-this.rim.intensity)*indWeight
        this.front.intensity+=(.31-.085*cloud-this.front.intensity)*indWeight
      }
    }else if(!whitebox&&settings.map!=='lab'){
      // Keep the biome's bounce colour. A thick rain front cuts direct
      // sunlight faster than rim light; unit silhouettes and local emissive
      // surfaces stay readable without adding another shadow-casting light.
      const rain=blend?.rain??(settings.weather==='rain'?(settings.intensity??.75):0)
      const cloud=T.MathUtils.smoothstep(rain,.08,1)
      const sheltered=settings.style==='facility'||settings.style==='orbital'
      const cover=cloud*(sheltered?.57:1)
      const [sx,sy,sz]=daylightDirection(settings.style)
      const direct=wClear*distance
      this.key.position.x+=(sx+860)*direct
      this.key.position.y+=(sy-1450)*direct
      this.key.position.z+=(sz+620)*direct
      if(sy<1450){
        // Rebalance the sun against open sky as the ground loses frontal
        // light. Do not change the rainy-day deposit or specular response.
        this.key.intensity+=.5*wClear
        this.sky.color.lerp(tmpBlend.setHex(0x8bb0d6),wClear*.47)
        this.sky.groundColor.lerp(tmpBlend.setHex(0x72523e),wClear*.36)
        this.rim.intensity+=.21*wClear
      }
      this.key.color.lerp(tmpBlend.setHex(0xaccfe2),.65*cover)
      this.sky.color.lerp(tmpBlend.setHex(0x799bb2),.48*cover)
      this.rim.color.lerp(tmpBlend.setHex(0x9ed7ee),.55*cover)
      this.key.intensity+=(.15*wClear-.87*cover)*keyMul
      this.sky.intensity-=(.41*cover+.08*wClear)*skyMul
      this.rim.intensity+=cover*.16
      this.front.intensity+=.02*wClear
      if(storm&&biome&&!sheltered){
        // Separate the sunlit face from the ambient side of a ledge.
        // Keep snow, sand, whitebox and indoor rigs on their original values.
        const relief=wClear+wRain
        this.sky.intensity*=1-.14*relief
        this.front.intensity*=1-.37*relief
        this.key.intensity+=keyMul*(.24*wClear+.33*cover)
        this.rim.intensity+=.17*wClear+.21*cover
      }
    }
    // Keep the sun direction matched to the baked transport. Take energy
    // out of the broad fill rather than making deep occlusion black.
    const direct=overview?0:fieldDaylight(settings)
    this.daylight=direct
    const clear=blend?.weights.clear??(settings.weather==='wind'?0:wClear)
    this.exteriorShade=CLEAR_EXTERIOR_SHADE*direct*clear
    this.scene.environmentIntensity=this.baseEnvironmentIntensity*(1-.095*direct)
    let receiverSky
    if(direct>0){
      this.key.intensity+=.32*keyMul*direct
      // Keep the terrain receiver's rejection threshold at its calibrated
      // level. Lowering it with the fill lets skylight leak into local lights.
      receiverSky=this.sky.intensity*(1-.17*direct)
      // Reduce diffuse fill by about 11% at full daylight. Keep the key,
      // reflection environment and rim unchanged for metal and silhouettes.
      this.sky.intensity*=1-.26*direct
      this.front.intensity*=1-.41*direct
      this.rim.intensity*=1-.075*direct
    }
    if(settings.map==='lab'&&settings.labLight==='night'&&!whitebox){
      // A break in the clouds behind the lane picks out silhouette edges.
      // The flash only affects the key, leaving the incandescent practicals warm.
      this.key.position.set(x+425*distance,1030*distance,z-1420*distance)
      this.key.color.setHex(0xb6d9ee)
      this.key.intensity=.51+flash*4.4
      this.sky.color.setHex(0x899fac)
      this.sky.groundColor.setHex(0x65564c)
      this.sky.intensity=.36
      this.rim.color.setHex(0x99c6cf)
      this.rim.intensity=.32
      this.front.intensity=.105
    }else if(settings.map==='lab'&&settings.labLight==='dusk'){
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
    const field=!whitebox&&settings.map!=='lab'
    const orbit=field&&typeof cycle==='object'?cycle:null
    const morning=orbit?.morning??0, dusk=orbit?.dusk??0
    const night=orbit?.night??(typeof cycle==='number'?cycle:0)
    const rain=blend?.rain??(settings.weather==='rain'?(settings.intensity??.75):0)
    const visibility=Math.max(.25,1-.62*T.MathUtils.smoothstep(rain,.08,1)-.32*wSnow-.38*wSand)
    const amber=this.duskGlow=dusk*(.40+.60*visibility)*(1-.80*night)
    const moon=this.moonlight=night*(.74+.26*visibility)
    const deep=night*(1-.15*(orbit?.moonArc??0)**2)

    // One shadow caster. Both arcs pass behind the field, so the hand-off
    // never crosses the zenith. At noon retain the authored biome direction.
    const dir=this.direction.subVectors(this.key.position,this.key.target.position)
    if(orbit){
      const sun=orbit.sunArc??0, lunar=orbit.moonArc??0
      const travel=sun*sun
      const east=sun<0
      const horizon=visibility*travel
      dir.x+=((east?1260:-1650)*distance-dir.x)*travel
      dir.y+=((east?760:610)*distance-dir.y)*horizon
      dir.z+=((east?-1090:-650)*distance-dir.z)*travel
      dir.x+=((470-880*lunar)*distance-dir.x)*night
      dir.y+=((1410-480*lunar*lunar)*distance-dir.y)*night
      dir.z+=(-1120*distance-dir.z)*night
      this.key.position.copy(this.key.target.position).add(dir)
    }
    dir.normalize()
    if(morning>0||dusk>0||night>0){
      if(morning>0){
        const m=morning*visibility
        this.key.color.lerp(tmpBlend.setHex(0xffc994),m*.58)
        this.sky.color.lerp(tmpBlend.setHex(0x9ec4e8),morning*.42)
        this.sky.groundColor.lerp(tmpBlend.setHex(0x786254),m*.32)
        this.rim.color.lerp(tmpBlend.setHex(0xd6ecff),morning*.35)
      }
      if(amber>0){
        // Sky and ground return carry the sunset into the shadow side too.
        this.key.color.lerp(tmpBlend.setHex(0xff873a),.96*amber)
        this.sky.color.lerp(tmpBlend.setHex(0xffaf76),.81*amber)
        this.sky.groundColor.lerp(tmpBlend.setHex(0xab603d),.80*amber)
        this.rim.color.lerp(tmpBlend.setHex(0xffbc80),.55*amber)
        this.front.color.lerp(tmpBlend.setHex(0xffcc9d),.44*amber)
      }
      if(night>0){
        // A silver key and a legible silhouette above a much darker sky
        // and ground. Keep some neutral frontal fill for paint and infantry.
        this.key.color.lerp(tmpBlend.setHex(0xa7caff),night*.95)
        this.sky.color.lerp(tmpBlend.setHex(0x607da9),night*.86)
        this.sky.groundColor.lerp(tmpBlend.setHex(0x303b50),night*.81)
        this.rim.color.lerp(tmpBlend.setHex(0x9ccaff),night*.72)
        this.front.color.lerp(tmpBlend.setHex(0xc7d9f2),night*.53)
      }
      const fill=(1-.13*morning-.22*amber)*(1-.63*deep)
      const key=(1-.14*morning-.13*amber)*(1-.68*night)
      this.key.intensity=(this.key.intensity-flash*4.5)*key+flash*4.5
      this.sky.intensity*=fill
      if(receiverSky!==undefined)receiverSky*=fill
      this.front.intensity*=1-.13*amber-.21*night
      this.rim.intensity*=1-.12*night+.075*moon
      this.exteriorShade*=(1-.25*morning-.94*amber)*(1-.65*night)
      this.daylight*=Math.max(0,1-.16*morning-.48*amber-.91*night)
      this.scene.environmentIntensity*=(1-.08*morning-.16*amber)*(1-.63*deep)
    }
    syncStageLights(this,receiverSky)
  }
  dispose(){for(const n of [this.sky,this.key,this.key.target,this.rim,this.front])n.removeFromParent();this.key.shadow.dispose()}
}
