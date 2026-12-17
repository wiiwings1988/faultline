import * as T from 'three'
import {SnowField,snowHeightScale} from './snow-state.ts'
import {groundSnow} from './snowpack.ts'
import {groundGeometry} from './geometry.mjs'

export class SnowSurface {
 constructor(root,width,height,site,makeGeometry=step=>groundGeometry(width,height,step),makeMaterial=mineralSnow){
  this.state=new SnowField(width,height,site)
  this.size={width,height,cell:this.state.cell,columns:this.state.columns,rows:this.state.rows,heightScale:snowHeightScale}
  this.texture=new T.DataTexture(this.state.data,this.state.columns,this.state.rows,T.RGBAFormat)
  this.texture.minFilter=this.texture.magFilter=T.LinearFilter
  this.texture.needsUpdate=true
  this.uniforms={terrainSnow:{value:this.texture},terrainSnowSize:{value:new T.Vector2(width,height)},terrainSnowTexel:{value:new T.Vector2(1/this.state.columns,1/this.state.rows)},snowWind:{value:new T.Vector2(1,0)}}
  const code=`uniform sampler2D terrainSnow;uniform vec2 terrainSnowSize,terrainSnowTexel,snowWind;varying vec2 snowWorldUV;
const float depthScale=${snowHeightScale.toFixed(2)};
float snowAt(vec2 delta){return texture2D(terrainSnow,snowWorldUV+delta*terrainSnowTexel).r*depthScale;}
float snowHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float snowNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(snowHash(i),snowHash(i+vec2(1.,0.)),f.x),mix(snowHash(i+vec2(0.,1.)),snowHash(i+1.),f.x),f.y);}
float snowGrain(vec2 p){return .48*snowNoise(p)+.27*snowNoise(p*2.45)+.16*snowNoise(p*5.91)+.09*snowNoise(p*11.5);}`
  const deform=shader=>{
   Object.assign(shader.uniforms,this.uniforms)
   shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\n'+code)
   shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    // The outer samples sit at 0 and size, not at half a cell inward.
    snowWorldUV=(position.xz/terrainSnowSize)*(1.-terrainSnowTexel)+.5*terrainSnowTexel;
    transformed.y+=snowAt(vec2(0.))+.025;
   `)
  }
  this.material=makeMaterial()
  const shade=this.material.onBeforeCompile
  this.material.onBeforeCompile=shader=>{
   deform(shader)
   shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+code)
   shade(shader)
  }
  this.mesh=new T.Mesh(makeGeometry(this.state.cell),this.material)
  this.mesh.receiveShadow=true;this.mesh.castShadow=false
  this.mesh.visible=false
  this.mesh.geometry.computeBoundingSphere()
  this.mesh.geometry.boundingSphere.radius+=snowHeightScale
  this.mesh.name='environment.snow.surface'
  this.mesh.customDepthMaterial=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
  this.mesh.customDepthMaterial.onBeforeCompile=deform
  this.mesh.customDepthMaterial.customProgramCacheKey=()=> 'faultline.snow.depth.3'
  root.add(this.mesh)
 }
 update(time,settings,poses){
  const {windDirection=-18,windStrength=.75}=settings
  const snowDepth=groundSnow(settings)
  const falling=settings.weather==='snow'?(settings.intensity??settings.weatherIntensity??.75):0
  this.mesh.visible=snowDepth>0
  if(!this.mesh.visible&&!(settings.snowDepth===0&&falling>0)){
   if(this.active)this.reset()
   return
  }
  this.active=true
  this.state.configure(snowDepth,windDirection,windStrength)
  const angle=windDirection*Math.PI/180
  this.uniforms.snowWind.value.set(Math.cos(angle),Math.sin(angle))
  if(this.state.update(time,falling,poses))this.texture.needsUpdate=true
 }
 reset(){this.active=false;this.state.reset()}
 heightAt(x,z){return this.state.heightAt(x,z)}
 dispose(){this.mesh.removeFromParent();this.mesh.geometry.dispose();this.material.dispose();this.mesh.customDepthMaterial.dispose();this.texture.dispose()}
}

function mineralSnow(){
  const material=new T.MeshStandardMaterial({color:0xc1cdd8,roughness:.94,metalness:.015})
  material.onBeforeCompile=shader=>{
   shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    vec4 snowData=texture2D(terrainSnow,snowWorldUV);
    vec2 p=(snowWorldUV-.5*terrainSnowTexel)/(1.-terrainSnowTexel)*terrainSnowSize;
    float grain=snowGrain(p*.239),salt=snowNoise(p*.775);
    vec2 air=vec2(dot(p,snowWind),dot(p,vec2(-snowWind.y,snowWind.x)));
    float sweep=snowGrain(vec2(.026,.147)*(air+snowGrain(p*.042)*2.1));
    float dune=snowGrain(vec2(.015,.022)*p+.17*grain);
    float h=snowData.r*depthScale;
    // Wind scour is ragged at grain scale. A boot or track compresses the
    // existing layer without punching a dark hole through the snow.
    float intact=h+3.*max(snowData.g,snowData.b);
    if(intact<.12+.51*grain+.19*salt)discard;
    float wideL=snowAt(vec2(-3.1,0.)),wideR=snowAt(vec2(3.1,0.));
    float wideT=snowAt(vec2(0.,-3.1)),wideB=snowAt(vec2(0.,3.1));
    float bowl=clamp(((wideL+wideR+wideT+wideB)*.25-h)*.212,0.,1.);
    float powder=smoothstep(.42,3.6,intact+.65*(sweep-.5));
    float crest=smoothstep(4.3,10.,h);
    diffuseColor.rgb*=.70+.12*dune+.15*sweep+.10*grain+.065*(salt-.5);
    diffuseColor.rgb*=mix(vec3(.52,.64,.73),vec3(.98,1.,1.02),powder);
    diffuseColor.rgb+=vec3(.081,.079,.064)*crest;
    // Cold hollows and a lit rim help read the broad drift from 40 degrees.
    float relief=snowAt(vec2(-5.,-3.8))-snowAt(vec2(5.,3.8));
    float pocket=smoothstep(.4,6.8,relief)*(1.-snowData.g);
    diffuseColor.rgb*=mix(vec3(1.),vec3(.68,.79,.92),pocket);
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.66,.76,.85),snowData.b*.78);
    // Live contact lowers geometry only. Occlusion from the real body and
    // the shallow hollows of existing tracks already supply the shading.
    diffuseColor.rgb*=1.-.24*bowl*(1.-snowData.g);
    diffuseColor.rgb+=vec3(.04,.045,.05)*snowData.a;
   `)
   shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
    float lo=snowAt(vec2(-1.,0.)),hi=snowAt(vec2(1.,0.));
    float top=snowAt(vec2(0.,-1.)),bottom=snowAt(vec2(0.,1.));
    float dx=snowGrain(p*.239+vec2(.55,0.))-snowGrain(p*.239-vec2(.55,0.));
    float dz=snowGrain(p*.239+vec2(0.,.55))-snowGrain(p*.239-vec2(0.,.55));
    vec2 gradient=vec2(lo-hi,top-bottom)+.26*vec2(wideL-wideR,wideT-wideB);
    gradient*=1.-.58*snowData.g;
    normal=normalize(mat3(viewMatrix)*vec3(gradient.x+dx*.51,6.8,gradient.y+dz*.51));
   `)
   shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(.94,.73,snowData.b);')
  }
  material.customProgramCacheKey=()=> 'faultline.snow.surface.3'
  return material
}
