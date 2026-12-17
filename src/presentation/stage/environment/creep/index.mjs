import * as T from 'three'
import atlasUri from '../../../../../assets/environment/creep/01/field.png'
import vesicleUri from '../../../../../assets/environment/creep/01/vesicles.png'
import {D,W,H} from '../../../../domain/shared.ts'
import {CreepState} from './state.ts'
import {groundSnow} from '../terrain/snowpack.ts'
import {disposeTree} from '../resources.mjs'

// The inherited atlas preserves the old branching growth, feeding cords and
// vesicles; only placement and Three PBR lighting change with the main stage.
export class Creep {
  root=new T.Group()
  state=new CreepState()
  origin=new T.Vector2(650,530)
  extent=new T.Vector2(1024,896)
  constructor(scene,terrain){
    this.terrain=terrain
    this.root.name='creep-surface'
    scene.add(this.root)
    this.uniforms={uTissue:{value:null},uVesicles:{value:null},uTime:{value:0},uColonized:{value:0},uRain:{value:0},uSnow:{value:0},uSnowMap:{value:null},uSnowScale:{value:0},uFieldSize:{value:new T.Vector2(W,H)},uOrigin:{value:this.origin},uExtent:{value:this.extent},uContactCount:{value:0},uContacts:{value:Array.from({length:32},()=>new T.Vector3())}}
    this.uniforms.uSinceFall={value:0}
    const geo=new T.PlaneGeometry(this.extent.x,this.extent.y,256,224).rotateX(-Math.PI/2)
    const p=geo.attributes.position,uv=geo.attributes.uv
    for(let i=0;i<p.count;i++)uv.setXY(i,(p.getX(i)+this.extent.x/2)/this.extent.x,(p.getZ(i)+this.extent.y/2)/this.extent.y)
    const material=new T.MeshStandardMaterial({color:0x573148,roughness:.44,metalness:.03,transparent:true,depthWrite:true,side:T.DoubleSide})
    material.customProgramCacheKey=()=> 'faultline-creep-01'
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,this.uniforms)
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\n'+vertexCommon)
        .replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\n'+normalVertex)
        .replace('#include <begin_vertex>','#include <begin_vertex>\n'+displaceVertex)
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+fragmentCommon)
        .replace('#include <color_fragment>','#include <color_fragment>\n'+colorFragment)
        .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\nvec3 impacts=rainReliefB(vTissueXZ);normal=normalize(normal+mat3(viewMatrix)*vec3(-impacts.y,0.,-impacts.z)*uRain);')
        .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(.51,.22,clamp(uRain*.8+vWetFilm,0.,1.));')
    }
    this.mesh=new T.Mesh(geo,material)
    this.mesh.position.set(this.origin.x+this.extent.x/2,0,this.origin.y+this.extent.y/2)
    this.mesh.receiveShadow=true
    this.mesh.castShadow=true
    const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide})
    depth.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,this.uniforms)
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\n'+vertexCommon).replace('#include <begin_vertex>','#include <begin_vertex>\n'+displaceVertex)
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D uTissue;uniform float uColonized;varying vec2 vTissueUv;')
        .replace('#include <alphatest_fragment>','#include <alphatest_fragment>\nvec4 field=texture2D(uTissue,vTissueUv);if(field.r>.978||uColonized-field.r<.008)discard;')
    }
    depth.customProgramCacheKey=()=> 'faultline-creep-depth-01'
    this.mesh.customDepthMaterial=depth
    this.mesh.renderOrder=1
    this.root.add(this.mesh)
  }
  async load(){
    const maps=await Promise.allSettled([atlasUri,vesicleUri].map(uri=>new T.TextureLoader().loadAsync(uri)))
    if(this.disposed||maps.some(m=>m.status==='rejected')){
      for(const m of maps)if(m.status==='fulfilled')m.value.dispose()
      throw Error('Creep material failed to load')
    }
    [this.atlas,this.vesicles]=maps.map(m=>m.value)
    for(const t of [this.atlas,this.vesicles]){t.flipY=false;t.generateMipmaps=false;t.minFilter=t.magFilter=T.LinearFilter}
    this.uniforms.uTissue.value=this.atlas;this.uniforms.uVesicles.value=this.vesicles
  }
  update(time,settings,poses){
    const state=this.state.update(time,settings),u=this.uniforms
    this.root.visible=settings.scene==='terrain'&&settings.creep
    const cover=groundSnow(settings)
    u.uTime.value=time;u.uColonized.value=state.colonized;u.uRain.value=state.rain
    u.uSinceFall.value=state.sinceFall
    u.uSnow.value=state.snow*Math.min(1,cover*6,settings.snowDepth??1)
    u.uSnowMap.value=this.terrain.snowTexture||this.atlas
    u.uSnowScale.value=cover>0?this.terrain.snowSize.heightScale:0
    const contacts=poses.filter(e=>e.kind!=='ore'&&e.x>this.origin.x-80&&e.x<this.origin.x+this.extent.x+80&&e.y>this.origin.y-80&&e.y<this.origin.y+this.extent.y+80).slice(0,32)
    u.uContactCount.value=contacts.length
    contacts.forEach((e,i)=>u.uContacts.value[i].set(e.x,e.y,D[e.kind].r*1.50))
  }
  reset(){this.state.reset()}
  // A ring over living tissue also clears the maximum height of its folds.
  ringClearance(x,z,r){
    if(!this.root.visible)return 0
    const {origin,extent}=this
    if(x+r<origin.x||x-r>origin.x+extent.x||z+r<origin.y||z-r>origin.y+extent.y)return 0
    return 6.2
  }
  diagnostics(){return {enabled:this.root.visible,atlas:[1024,896],contacts:this.uniforms.uContactCount.value}}
  dispose(){if(this.disposed)return;this.disposed=true;this.root.removeFromParent();this.mesh.customDepthMaterial.dispose();disposeTree(this.root);this.atlas?.dispose();this.vesicles?.dispose()}
}
const vertexCommon=`
uniform sampler2D uTissue,uVesicles,uSnowMap;
uniform float uTime,uColonized,uSnowScale;
uniform vec2 uOrigin,uExtent,uFieldSize;
uniform int uContactCount;
uniform vec3 uContacts[32];
varying vec2 vTissueUv,vTissueXZ;
vec4 tissueSample(vec2 p){vec4 q=texture2D(uTissue,p);q.a=texture2D(uVesicles,p).r;return q;}
float tissueHeight(vec4 q){return .10+smoothstep(.003,.071,uColonized-q.r)*(3.60+1.40*q.g+.90*q.a+.07*sin(1.47*uTime-15.*q.r));}
`
const normalVertex=`
vec2 tissueUv=uv,texel=vec2(1./1024.,1./896.);
float hl=tissueHeight(tissueSample(tissueUv-vec2(texel.x,0.))),hr=tissueHeight(tissueSample(tissueUv+vec2(texel.x,0.)));
float hd=tissueHeight(tissueSample(tissueUv-vec2(0.,texel.y))),hu=tissueHeight(tissueSample(tissueUv+vec2(0.,texel.y)));
objectNormal=normalize(vec3((hl-hr)*.7,1.,(hd-hu)*.7));
`
const displaceVertex=`
vTissueUv=uv;vTissueXZ=uOrigin+uv*uExtent;
vec4 tissue=tissueSample(uv);
float contact=0.;
for(int i=0;i<32;i++){if(i>=uContactCount)break;float r=uContacts[i].z;contact=max(contact,1.-smoothstep(r*.92,r*1.20,distance(vTissueXZ,uContacts[i].xy)));}
vec2 pixel=1./vec2(textureSize(uSnowMap,0));
vec2 snowUv=(vTissueXZ/uFieldSize)*(1.-pixel)+.5*pixel;
vec2 snowBed=texture2D(uSnowMap,snowUv).rg;
// Snow height already includes sole compression. Do not depress the whole
// membrane and underlying snow a second time around the selection radius.
if(uSnowScale>0.)contact=snowBed.g;
transformed.y=snowBed.r*uSnowScale+tissueHeight(tissue)*(1.-contact)+.06;
`
const fragmentCommon=`
uniform sampler2D uTissue,uVesicles;
uniform float uTime,uColonized,uRain,uSnow,uSinceFall;
varying vec2 vTissueUv,vTissueXZ;
vec4 tissueSample(vec2 p){vec4 q=texture2D(uTissue,p);q.a=texture2D(uVesicles,p).r;return q;}
float vWetFilm=0.;
float hashB(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
float noiseB(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hashB(i),hashB(i+vec2(1.,0.)),f.x),mix(hashB(i+vec2(0.,1.)),hashB(i+1.),f.x),f.y);}
vec3 rainReliefB(vec2 p){
 vec2 cell=floor(p/19.);
 vec3 ripple=vec3(0.);
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
   vec2 id=cell+vec2(float(i),float(j));
   float seed=hashB(id),period=2.3+seed*1.1;
   float age=mod(uTime+seed*13.7,period);
   vec2 center=(id+vec2(.19+.62*hashB(id+13.),.19+.62*hashB(id+37.)))*19.;
   vec2 off=p-center;
   float r=max(length(off),.01),radius=age*7.4;
   float delta=r-radius;
   float envelope=smoothstep(.0,.10,age)*(1.-smoothstep(.54,1.03,age));
   float bell=exp(-.57*delta*delta)*envelope;
   float wave=sin(delta*3.5);
   float h=.092*bell*wave;
   float derivative=.092*bell*(3.5*cos(delta*3.5)-1.14*delta*wave);
   ripple+=vec3(h,derivative*off/r);
 }
 return ripple;
}

// x=attached powder, y=wet melting rim, z=recent meltwater film.
// Prototype rhythm: ~0.45 s attachment, ~1.4 s rest, ~3.3 s melting, then wet
// tissue is exposed. Each small patch has its own phase; no global white wipe.
vec3 snowPatchesB(vec2 p){
 vec2 cell=floor(p/13.);
 vec3 cover=vec3(0.);
 float flux=(1.+.39*sin(.45*uTime)+.14*cos(1.2*uTime))/1.53;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
   vec2 id=cell+vec2(float(i),float(j));
   float seed=hashB(id),period=7.2+2.1*seed;
   float age=mod(uTime+seed*21.3,period);
   if(age<uSinceFall)continue;
   float cycle=floor((uTime+seed*21.3)/period);
   float random=hashB(id+cycle*.731);
   // Retain only 28% of the old candidate population. The gate changes only
   // while the previous patch has disappeared, never midway through melting.
   if(hashB(id*1.31+cycle*1.19+83.)>.28)continue;
   vec2 center=(id+vec2(.06+.88*hashB(id+cycle+7.),.06+.88*hashB(id-cycle+29.)))*13.;
   vec2 off=p-center;
   float angle=6.2831853*hashB(id+cycle+57.);
   float ca=cos(angle),sa=sin(angle);
   vec2 local=vec2(ca*off.x-sa*off.y,sa*off.x+ca*off.y);
   float stretch=.72+.85*hashB(id-cycle+43.);
   float attach=smoothstep(.0,.45,age);
   float melt=smoothstep(1.85,5.15,age);
   // A few naturally larger flakes remain readable at the fixed battlefield
   // scale. Their positions come from the same event field, not a showcase mark.
   float larger=1.+.22*step(.83,random);
   float radius=(3.65+2.9*random)*larger*attach*(1.-.93*melt);
   float broad=noiseB(p*.205+id*7.1);
   float torn=noiseB(p*.67+id*13.7);
   float fine=noiseB(p*1.73+id*2.3);
   float edgeNoise=3.35*(broad-.5)+1.65*(torn-.5)+.47*(fine-.5);
   float r=length(local*vec2(stretch,1./stretch));
   float edge=r-radius+edgeNoise*attach*(1.-.58*melt);
   float life=(1.-smoothstep(4.45,5.35,age))*smoothstep(.0,.17,age);
   float broken=smoothstep(.16+.35*melt,.39+.35*melt,.52*broad+.34*torn+.14*fine);
   float powder=(1.-smoothstep(-.68,.58,edge))*life*broken;
   powder*=.73+.27*smoothstep(.17,.79,fine);
   // The translucent rim expands relative to the shrinking white center.
   float rim=exp(-1.8*edge*edge)*smoothstep(.80,2.65,age)*(1.-smoothstep(4.8,5.7,age));
   rim*=.54+.46*broken;
   float film=(1.-smoothstep(4.1,6.45,age))*smoothstep(1.65,3.15,age);
   film*=1.-smoothstep(3.7+random*2.7,6.3+random*2.7,r+edgeNoise*.65);
   float supply=smoothstep(.12,.65,flux+.20*seed);
   cover=max(cover,vec3(powder,rim,film)*supply);
 }
 return cover;
}

`
const colorFragment=`
vec4 q=tissueSample(vTissueUv);
float front=uColonized-q.r+(noiseB(vTissueXZ*.77)-.5)*.007;
if(front<=-.008||q.r>.978)discard;
float body=smoothstep(.006,.061,front),roots=smoothstep(.10,.53,q.b);
float opacity=smoothstep(-.008,.008,front)*mix(.23+.72*roots,.992,body);
float grain=noiseB(vTissueXZ*.135),salt=noiseB(vTissueXZ*.37);
float pulse=pow(.5+.5*sin(uTime*3.33-length((vTissueUv-vec2(.79,.52))*vec2(32.,34.))+grain*1.9),4.);
vec3 meat=mix(vec3(.113,.057,.121),vec3(.269,.124,.215),clamp(.36*q.g+.44*grain+.20*salt,0.,1.));
vec3 cord=mix(vec3(.186,.078,.159),vec3(.357,.150,.244),.55*q.b+.20*pulse);
vec3 tissueColor=mix(meat,cord,q.b*mix(.87,.48,body));
tissueColor=mix(tissueColor,vec3(.281,.104,.255)+vec3(.094,.031,.055)*pulse,.42*smoothstep(.14,.78,q.a));
tissueColor*=.91+.09*grain;
if(uRain>0.){float stream=pow(.5+.5*sin(vTissueXZ.x*.16+vTissueXZ.y*.13-uTime*4.9+q.g*15.),7.);tissueColor*=mix(1.,.86,uRain);tissueColor+=vec3(.024,.035,.043)*stream*q.b*uRain;}
if(uSnow>0.){
 vec3 snow=snowPatchesB(vTissueXZ)*uSnow;
 tissueColor=mix(tissueColor,vec3(.34,.48,.61),.31*snow.y);
 tissueColor=mix(tissueColor,vec3(.77,.855,.94),snow.x*.96);
 vWetFilm=snow.z+.38*snow.y;
}
diffuseColor.rgb=sRGBTransferEOTF(vec4(tissueColor,1.)).rgb;diffuseColor.a*=opacity;
`
