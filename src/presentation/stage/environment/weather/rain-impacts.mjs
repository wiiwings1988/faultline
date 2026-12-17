import * as T from 'three'
import {windShader} from './wind-shader.mjs'
import {oceanWaveShader} from '../water-surface.mjs'
const vertex=`${windShader}\n${oceanWaveShader}
uniform vec2 extent,fieldOffset,reliefSize;uniform float intensity,seaLevel,coastalSurface;uniform sampler2D surfaceMask;attribute vec4 aSeed;varying vec2 localUv;varying float opacity;
void main(){
 float life=.65+aSeed.z*.53,cycle=floor(envTime/life+aSeed.w),q=fract(envTime/life+aSeed.w),born=(cycle-aSeed.w)*life;
 float impact=born+.78*life,u=clamp((q-.78)/.22,0.,1.);
 vec2 origin=vec2(-250.)+fract(aSeed.xy+cycle*vec2(.754877666,.569840296))*(extent+vec2(500.));
 float drift=(envTravelAt(impact)-envTravelAt(born))*2.9;
 vec2 p=origin+envWind.xy*drift;vec2 shift=mod(p+vec2(250.)-fieldOffset,extent+vec2(500.))+fieldOffset-vec2(250.)-p;p+=shift;origin+=shift;
 vec3 local=envParticle(impact,origin,(260.+aSeed.z*130.)*.4,born,vec3(.42,7.5,.015));p+=local.xz;
 float radius=(1.+sqrt(u)*5.)*(.6+aSeed.z*.8);localUv=uv*2.-1.;
 float height=.65;
 if(coastalSurface>1.5){
  vec4 shore=texture2D(surfaceMask,(p+8.)/(reliefSize+16.));
  height+=shore.r<.5?seaLevel+oceanWaveHeight(p,envWind,envTime):shore.b*320.-64.+.28;
 }else if(coastalSurface>.5&&texture2D(surfaceMask,clamp(p/extent,vec2(0.),vec2(1.))).r<.5)height+=seaLevel+oceanWaveHeight(p,envWind,envTime);
 vec3 world=vec3(p.x+position.x*radius,height,p.y+position.y*radius);
 opacity=q>=.78?(1.-u)*(1.-u)*(.18+.13*aSeed.z)*intensity:0.;
 vec2 domain=reliefSize.x>0.?reliefSize:extent;
 if(p.x<0.||p.y<0.||p.x>domain.x||p.y>domain.y)opacity=0.;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(world,1.);
}`
const fragment=`varying vec2 localUv;varying float opacity;void main(){float r=length(localUv);float ring=(1.-smoothstep(.055,.20,abs(r-.72)))*(1.-smoothstep(.94,1.,r));float breakUp=.65+.35*sin(atan(localUv.y,localUv.x)*5.+2.);float a=ring*opacity*breakUp;if(a<.003)discard;gl_FragColor=vec4(.64,.78,.86,a);#include <colorspace_fragment>}`.replace(';#include',';\n#include')
export class RainImpacts {
 constructor(root,uniforms,width,height){
  const base=new T.PlaneGeometry(2,2),geo=new T.InstancedBufferGeometry();geo.index=base.index;geo.attributes.position=base.attributes.position;geo.attributes.uv=base.attributes.uv
  const seeds=new Float32Array(1800*4);let h=23794
  // Same deterministic sequence as the rain particles. A subset has wet rings.
  for(let i=0;i<seeds.length;i++){h=Math.imul(h,1664525)+1013904223|0;seeds[i]=(h>>>0)/4294967296}
  geo.setAttribute('aSeed',new T.InstancedBufferAttribute(seeds,4));geo.instanceCount=1800
  this.material=new T.ShaderMaterial({uniforms:{...uniforms,extent:{value:new T.Vector2(width,height)},intensity:{value:.72},surfaceMask:{value:null},seaLevel:{value:0},coastalSurface:{value:0}},vertexShader:vertex,fragmentShader:fragment,transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false})
  Object.assign(this.material.uniforms,{fieldOffset:{value:new T.Vector2()},reliefSize:{value:new T.Vector2()}})
  this.mesh=new T.Mesh(geo,this.material);this.mesh.name='environment.rain.impacts';this.mesh.frustumCulled=false;this.mesh.renderOrder=2;root.add(this.mesh)
 }
 update(kind,intensity){this.mesh.visible=kind==='rain';this.material.uniforms.intensity.value=intensity;this.mesh.geometry.instanceCount=Math.round(1800*Math.pow(intensity,1.2))}
 setSurface(mask=null,seaLevel=0){const u=this.material.uniforms;u.surfaceMask.value=mask;u.seaLevel.value=seaLevel;u.coastalSurface.value=mask?1:0}
 dispose(){this.mesh.geometry.dispose();this.material.dispose();this.mesh.removeFromParent()}
}
