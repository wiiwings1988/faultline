import * as T from 'three'
import {windShader} from './wind-shader.mjs'
const randomSource=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
const vertex=`${windShader}
uniform vec2 extent,viewport,fieldOffset,reliefSize;uniform float intensity,mode,baseHeight;
uniform sampler2D reliefMap;
attribute vec4 aSeed;attribute float aEnd;varying float opacity;
void main(){
 bool snow=mode>1.5;float life=snow?6.+aSeed.z*4.:.65+aSeed.z*.53;
 float cycle=floor(envTime/life+aSeed.w),q=fract(envTime/life+aSeed.w),born=(cycle-aSeed.w)*life;
 float exposure=snow?.03:.032+.018*intensity;float t=max(born,envTime-aEnd*exposure),age=(t-born)/life;
 float peak=snow?330.+aSeed.z*170.:260.+aSeed.z*130.;
 vec2 origin=vec2(-250.)+fract(aSeed.xy+cycle*vec2(.754877666,.569840296))*(extent+vec2(500.));
 float drift=(envTravelAt(t)-envTravelAt(born))*(snow?1.06:2.9);
 vec2 positionXZ=origin+envWind.xy*drift;
 // Translate head/tail together at the world sampling boundary.
 vec2 current=origin+envWind.xy*(envTravel-envTravelAt(born))*(snow?1.06:2.9);
 vec2 wrapOffset=mod(current+vec2(250.)-fieldOffset,extent+vec2(500.))+fieldOffset-vec2(250.)-current;
 positionXZ+=wrapOffset;origin+=wrapOffset;
 vec3 local=envParticle(t,origin,peak*.4,born,snow?vec3(1.15,1.6,.14):vec3(.42,7.5,.015));
 float height=peak*(1.-age/(snow?1.:.78))+local.y;
 if(snow){positionXZ+=vec2(sin(t*1.5+aSeed.w*40.),cos(t*1.1+aSeed.z*30.))*(2.+aSeed.z*4.)*envWind.z;}
 vec3 p=vec3(positionXZ.x+local.x,baseHeight+max(.8,height),positionXZ.y+local.z);
 if(reliefSize.x>0.){
  vec2 hit=origin+envWind.xy*(envTravelAt(born+life*(snow?1.:.78))-envTravelAt(born))*(snow?1.06:2.9);
  p.y+=texture2D(reliefMap,(hit+8.)/(reliefSize+16.)).b*320.-64.;
 }
 gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
 gl_PointSize=clamp((snow?2.+aSeed.z*2.6:1.4)*viewport.y*projectionMatrix[1][1]*.5,1.,12.);
 opacity=smoothstep(0.,.025,q)*(1.-smoothstep(snow?.95:.76,snow?1.:.78,q))*(snow?.52:.29);
}
`
const fragment=`uniform float mode,intensity;varying float opacity;
void main(){float alpha=opacity;
 if(mode>1.5){vec2 p=gl_PointCoord-.5;float r=length(p);alpha*=1.-smoothstep(.10,.5,r);}
 vec3 tone=mode>1.5?vec3(.87,.93,.98):vec3(.65,.79,.88);
 gl_FragColor=vec4(tone,alpha*(.5+.5*intensity));
 #include <colorspace_fragment>
}`
function geometry(count,lines){
 const r=randomSource(lines?23794:19497),n=count*(lines?2:1),positions=new Float32Array(n*3),seeds=new Float32Array(n*4),ends=new Float32Array(n)
 for(let i=0;i<count;i++){
  const seed=[r(),r(),r(),r()]
  for(let e=0;e<(lines?2:1);e++){const p=i*(lines?2:1)+e;seeds.set(seed,p*4);ends[p]=e}
 }
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(positions,3));geo.setAttribute('aSeed',new T.BufferAttribute(seeds,4));geo.setAttribute('aEnd',new T.BufferAttribute(ends,1));return geo
}
export class Precipitation {
 constructor(root,uniforms,width,height){
  this.rainMaterial=new T.ShaderMaterial({uniforms:{...uniforms,extent:{value:new T.Vector2(width,height)},viewport:{value:new T.Vector2(1920,1080)},intensity:{value:.72},mode:{value:1},baseHeight:{value:0}},vertexShader:vertex,fragmentShader:fragment,transparent:true,depthWrite:false,toneMapped:false})
  this.snowMaterial=this.rainMaterial.clone();this.snowMaterial.uniforms={...this.rainMaterial.uniforms,...uniforms,mode:{value:2}}
  for(const m of [this.rainMaterial,this.snowMaterial]){
   Object.assign(m.uniforms,{fieldOffset:{value:new T.Vector2()},reliefSize:{value:new T.Vector2()},reliefMap:{value:null}})
  }
  this.rain=new T.LineSegments(geometry(9200,true),this.rainMaterial);this.snow=new T.Points(geometry(10400,false),this.snowMaterial)
  this.rain.name='environment.rain.world';this.snow.name='environment.snow.world';this.rain.frustumCulled=this.snow.frustumCulled=false
  this.rain.renderOrder=this.snow.renderOrder=4;root.add(this.rain,this.snow)
 }
 setBaseHeight(height){for(const m of [this.rainMaterial,this.snowMaterial])m.uniforms.baseHeight.value=height}
 update(kind,intensity,viewport){
  const amount=Math.pow(intensity,1.2)
  this.rain.visible=kind==='rain';this.snow.visible=kind==='snow'
  this.rain.geometry.setDrawRange(0,Math.round(9200*amount)*2);this.snow.geometry.setDrawRange(0,Math.round(10400*amount))
  for(const m of [this.rainMaterial,this.snowMaterial]){m.uniforms.intensity.value=intensity;if(viewport)m.uniforms.viewport.value.copy(viewport)}
 }
 dispose(){for(const n of [this.rain,this.snow]){n.geometry.dispose();n.material.dispose();n.removeFromParent()}}
}
