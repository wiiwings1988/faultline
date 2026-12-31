import * as T from 'three'
import {Precipitation} from './precipitation.mjs'
import {SandVolume} from './sand-volume.mjs'
import {RainImpacts} from './rain-impacts.mjs'
import {flightUniforms,getDummySurfaceMask} from './flight.mjs'
import {createWindUniforms,updateWindUniforms} from './wind-shader.mjs'

/** Only visual weather, driven by public snapshots and the match clock. */
export class Weather {
 constructor(scene,wind,{width=2560,height=1664,sourceScene=scene,wetSurface}={}){
  this.scene=sourceScene;this.wind=wind;this.root=new T.Group();this.root.name='environment.weather';scene.add(this.root)
  this.uniforms=createWindUniforms()
  this.flight=flightUniforms(this.uniforms,width,height)
  this.precipitation=new Precipitation(this.root,this.flight)
  this.volume=new SandVolume(this.root,this.uniforms,width,height)
  this.impacts=new RainImpacts(this.root,this.flight,wetSurface)
  this.flash=0;this.lastTick=-1;this.kind='clear';this.width=width;this.height=height
  const vertices=[];let x=width*.65,z=height*.34
  for(let y=700;y>20;y-=35){const nx=x+Math.sin(y*1.37)*24,nz=z+Math.cos(y*.83)*12;vertices.push(x,y,z,nx,y-35,nz);x=nx;z=nz}
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  this.bolt=new T.LineSegments(geo,new T.LineBasicMaterial({color:0xe0ebff,transparent:true,depthWrite:false}));this.bolt.renderOrder=26;this.bolt.visible=false;this.root.add(this.bolt)
 }
 setSurface(mask,seaLevel){
  this.flight.surfaceMask.value=mask||getDummySurfaceMask()
  this.flight.seaLevel.value=seaLevel
  this.flight.coastalSurface.value=mask?1:0
 }
 setRelief(mask,seaLevel,steppedPools=false){
  this.relief=mask
  this.setSurface(mask,seaLevel)
  this.flight.coastalSurface.value=steppedPools?3:2
  this.flight.reliefSize.value.set(this.width,this.height)
  this.volume.mesh.scale.y=700/440
  this.volume.mesh.position.y=300
  this.volume.material.uniforms.reliefMap.value=mask
  this.volume.material.uniforms.reliefSize.value.set(this.width,this.height)
 }
 // The particle window wraps whole trajectories into the current view.
 // Stable world positions keep drops anchored while the camera pans.
 placeWindow(camera){
  const {w,h}=camera.bounds()
  const x=Math.min(this.width,Math.max(2560,w+120)),z=Math.min(this.height,Math.max(1664,h+460))
  this.flight.extent.value.set(x,z)
  this.flight.fieldOffset.value.set(camera.center.x-x*.5,camera.center.y-z*.5)
 }
 accept(frame,time){
  if(frame.tick===0&&this.lastTick>0)this.reset()
  if(frame.tick===this.lastTick)return
  this.lastTick=frame.tick
  for(const event of frame.fx??[])if(event.type==='blast')this.wind.add({x:event.x,z:event.y,start:time,radius:220,strength:3.7,speed:520,width:40,life:3.2})
 }
 update(time,settings={},camera){
  if(this.relief&&camera?.bounds)this.placeWindow(camera)
  const blend=settings.weatherBlend??null
  this.kind=settings.weather??'clear';this.intensity=T.MathUtils.clamp(settings.intensity??.72,0,1)
  const windSettings=blend?{windStrength:blend.windStrength,windDirection:blend.windDirection}:settings
  this.wind.configure(windSettings);updateWindUniforms(this.uniforms,this.wind,time)
  this.flight.bearing.value=T.MathUtils.degToRad(this.wind.direction)
  const rainIntensity=blend?blend.rain:(this.kind==='rain'?this.intensity:0)
  const snowIntensity=blend?blend.snow:(this.kind==='snow'?this.intensity:0)
  this.flight.intensity.value=rainIntensity
  this.flight.snowIntensity.value=snowIntensity
  this.flight.industrial.value=settings.industrial?1:0
  const phase=((time-3.3)%11.7+11.7)%11.7
  const thunder=blend?blend.thunder:(this.kind==='rain'?T.MathUtils.clamp(settings.thunder??0,0,1):0)
  this.flash=thunder*(Math.exp(-Math.pow(phase/.055,2))+.62*Math.exp(-Math.pow((phase-.17)/.045,2)))
  this.bolt.visible=this.flash>.015;this.bolt.material.opacity=this.flash*.9
  this.precipitation.update(this.kind,this.intensity,blend)
  this.impacts.update('rain',this.precipitation.rain.geometry.instanceCount)
  this.volume.update(this.kind,this.intensity,camera?.camera??camera,this.scene,blend)
 }
 /** The owning stage supplies depth from its own renderer and camera. */
 setDepth(texture,width,height){
  this.volume.setDepth(texture,width,height)
 }
 setQualityProfile(profile){
  if(!profile)return
  this.precipitation.setDensityScale(profile.weatherParticleScale??1)
  this.volume.setStepCount(profile.sandSteps??8)
 }

 stats(){return {weather:this.kind,rain:this.precipitation.rain.geometry.instanceCount,snow:this.precipitation.snow.geometry.instanceCount,events:this.wind.events.length,volume:this.volume.mesh.visible,depth:this.volume.hasRealDepth,flash:this.flash}}
 reset(){this.wind.reset();this.lastTick=-1;this.flash=0}
 dispose(){this.impacts.dispose();this.precipitation.dispose();this.volume.dispose();this.bolt.geometry.dispose();this.bolt.material.dispose();this.root.removeFromParent();this.root.clear()}
}
