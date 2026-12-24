import * as T from 'three'
import {W,H,coastalTerrain,coastalToWorld,mapLayout} from '../../../../domain/shared.ts'
import landURL from '../../../../../assets/environment/coastal/02/land-source.png'
import apronURL from '../../../../../assets/environment/coastal/02/apron-source.jpg'
import {oceanWaveShader} from '../water-surface.mjs'
import {coastalGrit} from './powder.mjs'
import {filmUniforms,waterFilm} from '../wet-film.mjs'
import {groundSnow} from '../terrain/snowpack.ts'
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)}
function layoutTexture(){
 const columns=641,rows=417,data=new Uint8Array(columns*rows*4),map=mapLayout('coastal')
 const sites=coastalTerrain.bases.map(p=>coastalToWorld(p.x,p.y)),pit=coastalToWorld(coastalTerrain.boss.x,coastalTerrain.boss.y),lanes=[]
 for(const sign of [1,-1]){const x=v=>sign===1?v:1000-v
  for(const [a,b]of [[[170,225],[300,280]],[[170,575],[300,520]],[[300,280],[380,425]],[[300,520],[380,475]],[[300,280],[325,160]],[[325,160],[500,230]],[[300,520],[360,660]],[[170,225],[170,575]]])lanes.push([coastalToWorld(x(a[0]),a[1]),coastalToWorld(x(b[0]),b[1])])
 }
 for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
  const x=i/(columns-1)*W,z=j/(rows-1)*H;let hard=0,dust=0,mineral=0,lane=0
  for(const p of [...sites,...map.bays])hard=Math.max(hard,1-smooth(90,155,Math.hypot(x-p.x,(z-p.y)*1.1)))
  for(const p of map.rocks)dust=Math.max(dust,(1-smooth(p.r,p.r*1.8,Math.hypot(x-p.x,z-p.y)))*.75)
  const d=Math.hypot((x-pit.x)*.78,(z-pit.y)*1.1);dust=Math.max(dust,(1-smooth(140,260,d))*smooth(100,190,d)*.8)
  for(const [a,b]of lanes){const vx=b.x-a.x,vz=b.y-a.y,t=Math.max(0,Math.min(1,((x-a.x)*vx+(z-a.y)*vz)/(vx*vx+vz*vz)));lane=Math.max(lane,1-smooth(18,51,Math.hypot(x-a.x-vx*t,z-a.y-vz*t)))}
  for(const p of map.ores)mineral=Math.max(mineral,1-smooth(28,78,Math.hypot(x-p.x,z-p.y)))
  const k=(j*columns+i)*4;data[k]=Math.round(hard*255);data[k+1]=Math.round(dust*255);data[k+2]=Math.round(mineral*255);data[k+3]=Math.round(lane*255)
 }
 const texture=new T.DataTexture(data,columns,rows,T.RGBAFormat);texture.minFilter=texture.magFilter=T.LinearFilter;texture.needsUpdate=true;return texture
}
function noiseTexture(){
 const data=new Uint8Array(256*256);let seed=0x891338
 for(let i=0;i<data.length;i++){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;data[i]=seed&255}
 const texture=new T.DataTexture(data,256,256,T.RedFormat);texture.minFilter=texture.magFilter=T.LinearFilter;texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.colorSpace=T.NoColorSpace;texture.needsUpdate=true;return texture
}
const sunCalls=coastalTerrain.bases.map(p=>{const q=coastalToWorld(p.x,p.y);return `cSunChart(vec2(${q.x.toFixed(4)},${q.y.toFixed(4)}),${p.team?-1:1}.,world,total,weight);`}).join('\n')
const lampSpills=mapLayout('coastal').rocks.slice(0,4).map(p=>`{vec2 D=world.xz-vec2(${p.x.toFixed(4)},${p.y.toFixed(4)});beam+=exp(-dot(D,D)*.00028);}`).join('\n')
// 03.3 has one visually authored shelf. Repeat its light composition in the
// four base districts, at physical battle-camera scale, with overlapping falloff.
export const sunChartSampling=`
void cSunChart(vec2 origin,float side,vec2 world,inout float total,inout float weight){
 vec2 delta=world-origin,p=vec2(delta.x*side,delta.y)+vec2(333.,25.);
 vec2 warp=p*vec2(.008,.014)+vec2(-.17,.093)*terrainTime;
 float cloud=cFB(warp+vec2(.29*cFB(warp*1.6),.34));
 float lane=p.x*.79-.68*p.y-571.+(cloud-.5)*139.;
 float w=exp(-dot(delta,delta)/220000.);
 total+=(.19+.81*cBand(lane,54.,162.))*w;weight+=w;
}
float coastalSun(vec2 world){float total=0.,weight=0.;${sunCalls}return total/max(.00001,weight);}
`
const chartAnchors=coastalTerrain.bases.map(p=>{const q=coastalToWorld(p.x,p.y);return `cChart(vec2(${q.x.toFixed(4)},${q.y.toFixed(4)}),${p.team?-1:1}.,world,best,chart,gate);`}).join('\n')
/** This exact sampling block is shared with the owning stage's wet-film pass. */
export const coastalSurfaceSampling=`
uniform sampler2D noiseMap,landMap,apronMap,coastalLayout;
uniform vec2 coastalMapSize;
uniform float terrainTime,terrainWet,coastalSnow;
vec2 legacyXZ(vec2 world){return vec2(world.x,world.y-coastalMapSize.y*.5);}
float cN(vec2 p){return texture2D(noiseMap,p/256.).r;}
float cFB(vec2 p){return cN(p)*.48+cN(p*2.41)*.26+cN(p*5.73)*.15+cN(p*13.)*.11;}
float cBand(float d,float a,float b){return 1.-smoothstep(a,b,abs(d));}
float wetNoise(vec2 p){return cN(p);}
${waterFilm}
void cChart(vec2 origin,float side,vec2 world,inout float best,inout vec2 chart,inout float gate){
 float d=length(world-origin);if(d<best){best=d;chart=vec2((world.x-origin.x)*side,(world.y-origin.y))+vec2(333.,25.);gate=1.-smoothstep(260.,465.,d);}
}
vec2 coastalSiteChart(vec2 world){vec2 chart=legacyXZ(world);float best=1e8,gate=0.;${chartAnchors}return chart;}
${sunChartSampling}
vec3 coastalApron(vec2 world){
 vec2 chart=legacyXZ(world);float best=1e8,gate=0.;
 ${chartAnchors}
 vec3 atlas=texture2D(apronMap,clamp(vec2(chart.x/1152.,.5+chart.y/576.),vec2(0.),vec2(1.))).rgb;
 vec4 site=texture2D(coastalLayout,clamp(world/coastalMapSize,vec2(0.),vec2(1.)));
 #ifdef COASTAL_SNOW_BED
  // The pack already exposes broken patches along traffic routes. Fade the
  // straight road tint under snow while retaining the actual apron markings.
  site.a*=1.-smoothstep(0.,.46,coastalSnow);
 #endif
 return vec3(mix(.502,atlas.r,gate),atlas.g*gate,max(atlas.b*gate,clamp(site.a*.45+site.r*.24,0.,1.)));
}
// The actual bay has a surveyed depth atlas. Other consumers of this
// material (including the independent soil study) keep the original mask.
#define BAY_PUDDLES
uniform sampler2D bayDepth;
bool hasPits(){return textureSize(bayDepth,0).x>1;}
float pitAt(vec2 p){
 return texture2D(bayDepth,(p+1.)/(coastalMapSize+2.)).r;
}
float pitLevel(vec2 p,float level){
 // At low water only the deepest pockets break the surface. Preserve the
 // established bank shape at full heavy rain and at storm levels.
 float dry=1.-level;
 float edge=.07+.28*dry+.23*dry*dry+.39*(1.-smoothstep(0.,.44,level));
 // Keep fine gravel on the bank; it should not cut pixels out of the water.
 float grain=.013*(cN(p*.065)-.5);
 return pitAt(p)-edge+grain;
}
float pitFill(float level){return smoothstep(.012,.31,level);}
float coastalWetMask(vec2 world){
 if(standingWater<=.012)return 0.;
 #ifdef BAY_PUDDLES
  if(hasPits()){
   float rain=standingWater;
   return pitFill(rain)*smoothstep(.004,.105,pitLevel(world,rain));
  }
 #endif
 vec2 p=legacyXZ(world);float v=cFB(p*.009+vec2(.06,-.04)),crust=cFB(p*.034),grit=cFB(p*.157),road=coastalApron(world).b;
 float pits=.63*crust+.22*grit+.15*v;
 vec3 coat=rainCover(world,pits,road);
 return .93*coat.y+.07*coat.x;
}
`
const materialCode=`${coastalSurfaceSampling}
#ifdef COASTAL_SNOW_BED
${coastalGrit}
#endif
varying vec3 coastalWorld;
float cLobe(float ndh,float r){float a=r*r,d=1.+(a-1.)*pow(clamp(ndh,0.,1.),2.);return a*a/max(.00001,d*d);}
vec3 coastalColour(vec3 world,vec3 N,vec3 eye,vec3 light,float rockLit,float rockMode){
 vec2 p=legacyXZ(world.xz),g=vec2(p.x+.51*world.y*.55,p.y-.413*world.y*.55);
 float rainy=terrainWet,sky=clamp(N.y*.54+.46,0.,1.),nl=clamp(dot(N,light),0.,1.),nv=clamp(dot(N,eye),0.,1.);
 vec3 H=normalize(light+eye),skyC=mix(vec3(.79,.86,.95),vec3(.67,.83,1.),rainy),key=mix(vec3(1.03,.87,.67),vec3(.91,.92,.93),rainy);
 vec3 signs=coastalApron(world.xz);
 float road=signs.b,paint=signs.g;
 float v=0.,crustMix=0.,fine=0.,grit=0.;
 #ifdef ATLAS_SURVEYED
  bool needWet=standingWater>.012||rainy>.001;
  bool needSnow=coastalSnow>.001;
  #ifdef ATLAS_STORM
   needSnow=needSnow||stormPerennial;
  #endif
  if(needWet||needSnow){
   v=cFB(p*.009+vec2(.06,-.04));fine=cN(g*.772);grit=cFB(g*.157);
  }
  bool needCrust=needWet;
  #ifdef ATLAS_GROUND
   needCrust=needCrust||!sourceEnabled;
  #else
   needCrust=true;
  #endif
  if(needCrust){
   crustMix=cFB(p*.034);
  }
 #else
  v=cFB(p*.009+vec2(.06,-.04));crustMix=cFB(p*.034);fine=cN(g*.772);grit=cFB(g*.157);
 #endif
 float pits=.63*crustMix+.22*grit+.15*v;
 vec3 coat=vec3(0.);
 #ifdef ATLAS_SURVEYED
  if(needWet)
 #endif
 {
  #ifdef BAY_PUDDLES
  if(hasPits()){
   // The ground stays granular between pools. Dark wet soil extends just
   // beyond each waterline; the separate level water mesh covers its centre.
   float rain=standingWater;
   float line=pitLevel(world.xz,rain);
   float margin=smoothstep(-.106,-.015,line)*(1.-smoothstep(.01,.12,line));
   coat=vec3(rainy*(.24+.40*smoothstep(.33,.62,pits)),0.,1.92*margin*pitFill(rain));
  }else
  #endif
  {coat=rainCover(world.xz,pits,road);}
 }
 float film=coat.x,pool=coat.y*smoothstep(.78,.98,N.y);
 float sun=coastalSun(world.xz);
 float slope=rockMode>.5?1.:smoothstep(.42,8.9,abs(world.y));
 vec3 colour=vec3(0.);
 #ifdef ATLAS_SURVEYED
  if(max(film,pool)>.001){
 #endif
 float slant=p.x+p.y*.51+44.*(v-.52),diagonal=cBand(slant-605.,37.,188.)+.53*cBand(slant-246.,21.,105.),sunbeam=.36+.59*diagonal+.20*v;
 vec2 siteChart=coastalSiteChart(world.xz);
 vec3 grain=texture2D(landMap,clamp(vec2(siteChart.x/1152.,.5+siteChart.y/842.),vec2(0.),vec2(1.))).rgb;
 float stone=smoothstep(.28,.72,.68*crustMix+.32*v),sandy=smoothstep(.42,.67,v*.6+.4*crustMix);
 vec3 bed=mix(vec3(.238,.248,.256),vec3(.348,.311,.267),sandy)*mix(.79,1.14,stone);
 bed=mix(bed,vec3(.349,.353,.361)*(.88+.22*crustMix),.78*road);
 bed*=.69+min(.41,1.16*dot(grain,vec3(.234,.658,.108)))+.20*grit+.12*(fine-.5);
 bed*=.74+1.26*(signs.r-.302);bed=mix(bed,vec3(.81,.61,.285),paint*(.51+.29*grit));
 float crack=abs(cFB(p*.026+.51*grit)-.485);bed*=1.-.13*cBand(crack,.001,.012)*(1.-.72*road);bed*=1.-.12*rainy-.086*film;
 vec3 asphalt=bed*(skyC*.643+key*(.78*nl*rockLit*sunbeam))*(.641+.352*rockLit);
 // The damp margin separates glassy shallows from porous ground. Preserve
 // the mineral texture under the water, including when the sky clears.
 asphalt*=1.-.16*coat.z;
 if(max(max(film,pool),rainy)>.001){
  float dome=cBand(siteChart.x-.56*siteChart.y+55.*(crustMix-.46)-574.,12.,192.),glow=cBand(siteChart.x+.18*siteChart.y-941.,23.,137.),scatter=cFB(vec2(.074,.37)*p+vec2(-terrainTime*.042,terrainTime*.10));
  vec3 reflection=mix(vec3(.12,.18,.241),vec3(.42,.53,.59),dome*.86)+vec3(.47,.17,.036)*glow*(.36+.7*stone)+vec3(.15,.24,.28)*cBand(p.x-.31*p.y-161.,11.,56.);
  float bright=clamp(.79+.43*scatter+.15*(fine-.5),.42,1.26);
  asphalt=mix(asphalt,reflection*bright,(.18*pool+.105*film)*(.38+.62*rockLit));
  if(max(film,pool)>.001&&rockMode<.5){
   vec3 toEye=inverseTransformDirection(vec3(0.,0.,1.),viewMatrix);
   vec2 water=vec2(film*(.72+.28*stone),pool);
   vec3 returnLight=rainSky(world.xz,N,toEye,light,rockLit,water);
   asphalt+=returnLight*(.83+.19*road+.09*stone);
  }
  asphalt+=vec3(.127,.19,.24)*rainy*clamp((scatter-.49)*3.8,0.,1.)*film*(.34+dome)*rockLit;
 }
 asphalt+=vec3(.078,.091,.094)*sunbeam*rockLit*smoothstep(.74,.94,fine)*crustMix;
 // Actual crane-lamp positions from public map props, not screen tint.
 float beam=0.;${lampSpills}
 asphalt+=vec3(.354,.197,.059)*beam*(.58+.76*film)*(.5+crustMix);
 // 03.3 basalt faces: cold sky return, warm seams and directional wet sheen.
 colour=asphalt;
 if(slope>.001){
  float fault=abs(cFB(g*vec2(.034,.043))-.524),strata=.5+.5*sin(world.y*.25+cFB(p*.045)*4.);
  vec3 rock=vec3(.086,.106,.14)*(.22+.87*grit+.55*fine)*(.40+.54*sky+.89*nl*rockLit);
  rock+=vec3(.105,.14,.176)*cLobe(dot(N,H),.33)*(.21+.59*rainy)*rockLit;
  if(rainy>.001){
   float ridgeLight=pow(clamp(dot(N,H),0.,1.),44.);
   rock+=vec3(.13,.185,.23)*rainy*rockLit*ridgeLight*(.46+.82*grit);
  }
  rock+=vec3(.039,.068,.096)*pow(1.-nv,2.)*sky;
  rock+=vec3(.08,.59,.81)*smoothstep(11.,71.,-world.y)*(.045+.18*crustMix);
  rock*=.84+.22*strata;rock*=1.-.18*cBand(fault,.001,.017);
  // Original mat11 low chips inherit their host bed; otherwise each tiny
  // triangle becomes a dark blue mountain and reads as screen-space speckle.
  if(rockMode>.5&&world.y>-.8&&world.y<3.2){
   rock=mix(rock*.93,asphalt*.83,.51);
   rock+=vec3(.089,.106,.117)*sky*rockLit*(1.-smoothstep(1.37,3.14,world.y));
  }
  colour=mix(asphalt,rock,slope);
 }
 // Restore 03.3 look1: directional late-afternoon light, cool cloud shadow,
 // mineral/grass staining and thin warm reflection along the working shelf.
 float clearWeather=(1.-rainy)*(1.-coastalSnow);
 if(clearWeather>.001){
  float gust=cFB(p*vec2(.021,.179)+vec2(-.71*terrainTime,.13*terrainTime));
  vec3 moss=mix(vec3(.165,.17,.103),vec3(.477,.452,.231),smoothstep(.295,.724,cFB(.043*p)+.19*(gust-.49)));
  float cover=smoothstep(.46,.7,cFB(p*.033)*.77+.23*gust);
  vec3 afternoon=mix(colour,moss*(.6+.38*rockLit)*(.5+sky),cover*.61);
  afternoon*=mix(vec3(.657,.81,1.024),vec3(1.32,1.122,.86),sun*(.37+.63*rockLit));
  afternoon+=vec3(1.,.792,.444)*.21*nl*rockLit*sun;
  colour=mix(colour,afternoon,clearWeather*(1.-.72*pool*(1.-rockMode)));
 }
 #ifdef ATLAS_SURVEYED
  }
 #endif
 if(coastalSnow>.001){
  float flurry=cFB(p*vec2(.016,.047)+vec2(.52,.13)*cFB(p*.024)),drift=cFB(vec2(.0048,.013)*p+.28*flurry),rim=cFB(p*.085),dusting=smoothstep(.27,.65,.38*drift+.36*flurry+.26*v);
  float amount=smoothstep(.27,.875,N.y+.54*(.54*flurry+.19*drift+.19*rim-.52))*.87*(1.-.76*smoothstep(3.,32.,-world.y));
  vec3 crystal=mix(vec3(.308,.451,.661),vec3(.904,.963,1.),sky*(.29+.71*rockLit)*(.69+.31*nl));
  crystal*=.733+.219*dusting+.126*(cFB(p*vec2(.022,.103))-.52)+.091*(cN(p*.64)-.48);
  #ifdef COASTAL_SNOW_BED
   // Exposed ground keeps the 03.3 substrate. Only ledges collect a
   // broken dusting below the separate, three-dimensional snow caps.
   float rime=rockMode*smoothstep(.36,.85,N.y)*smoothstep(.31,.69,.58*rim+.42*grit);
   vec3 substrate=colour*vec3(.85,.91,.96)+vec3(.029,.048,.066);
   if(rockMode<.5){
    float footprint=max(length(dFdx(world.xz)),length(dFdy(world.xz)));
    vec4 gravel=shoreGrit(noiseMap,world.xz,footprint);
    // Mineral fines stay dark in the gaps. The broken faces catch the same
    // moving key as the existing coarse ground, including actual shadows.
    float facet=clamp(-dot(gravel.ba,light.xz)*3.4,-.36,.42);
    float slate=smoothstep(.26,.74,.57*crustMix+.43*grit);
    vec3 rockTint=mix(vec3(1.09,.98,.88),vec3(.86,.98,1.09),slate);
    substrate*=rockTint*(.91+.21*gravel.r+.45*(grit-.5));
    substrate+=vec3(.11,.13,.15)*gravel.r*(.3+rockLit*(.47+facet));
    substrate*=1.+facet*rockLit*(.35+.65*gravel.r);
   }
   colour=mix(colour,mix(substrate,crystal,.46*amount*rime),coastalSnow);
  #else
   colour=mix(colour*vec3(.72,.862,.973)+vec3(.072,.112,.151),crystal,amount*coastalSnow);
  #endif
 }
 return max(vec3(.002),colour);
}
`
const combatPointLights=`
 #if NUM_POINT_LIGHTS > 0
  {
   vec3 combatAcc=vec3(0.);
   vec3 cViewN=normalize(normal);
   vec3 cViewDir=normalize(vViewPosition);
   vec3 cAlbedo=clamp(outgoingLight*1.55+vec3(.04),vec3(.04),vec3(.86));
   IncidentLight ptLight;
   #pragma unroll_loop_start
   for(int i=0;i<NUM_POINT_LIGHTS;i++){
    if(dot(pointLights[i].color,vec3(1.))>0.){
     getPointLightInfo(pointLights[i],-vViewPosition,ptLight);
     if(ptLight.visible){
      float ndl=max(0.,dot(cViewN,ptLight.direction));
      vec3 hDir=normalize(ptLight.direction+cViewDir);
      float spec=pow(max(0.,dot(cViewN,hDir)),28.)*.16;
      combatAcc+=ptLight.color*(cAlbedo*ndl*.52+vec3(spec));
     }
    }
   }
   #pragma unroll_loop_end
   outgoingLight+=combatAcc;
  }
 #endif
`
function hookSurface(material,uniforms,rock){
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms)
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 coastalWorld;').replace('#include <begin_vertex>','#include <begin_vertex>\ncoastalWorld=(modelMatrix*vec4(position,1.)).xyz;')
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+materialCode).replace('#include <shadowmap_pars_fragment>','#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>')
  shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
   vec2 g=legacyXZ(coastalWorld.xz);float gritX=cN(g*.8)-.5,gritZ=cN(g*.73+.21)-.5;
   vec3 perturb=mat3(viewMatrix)*vec3(gritX,0.,gritZ);normal=normalize(normal+perturb*${rock?'.30':'.15'}*(1.-coastalWetMask(coastalWorld.xz)*.68));
  `)
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
   vec3 stageLight=normalize(vec3(-.65,.92,-.79));float stageGain=1.;
   #if NUM_DIR_LIGHTS > 0
    stageLight=inverseTransformDirection(directionalLights[0].direction,viewMatrix);
    stageGain=clamp(.65+.35*dot(directionalLights[0].color,vec3(.234,.658,.108))/2.4,.45,2.4);
   #endif
   vec3 oldColour=coastalColour(coastalWorld,inverseTransformDirection(normal,viewMatrix),normalize(cameraPosition-coastalWorld),stageLight,getShadowMask(),${rock?'1.':'0.'});
   outgoingLight=pow(max(vec3(.001),oldColour*stageGain),vec3(2.2));
   ${combatPointLights}
   #include <opaque_fragment>
  `)
 }
 material.customProgramCacheKey=()=> 'coastal.03.3.surface.physical-scale.6.'+rock
 return material
}
export class CoastalMaterials {
 constructor(){
  const layout=layoutTexture(),noise=noiseTexture(),placeholder=new T.DataTexture(new Uint8Array([128,128,128,255]),1,1,T.RGBAFormat);placeholder.needsUpdate=true
  this.uniforms={...filmUniforms(),noiseMap:{value:noise},landMap:{value:placeholder},apronMap:{value:placeholder},coastalLayout:{value:layout},coastalMapSize:{value:new T.Vector2(W,H)},terrainTime:{value:0},terrainWet:{value:0},coastalSnow:{value:0}}
  this.uniforms.bayDepth={value:placeholder}
  this.surface={uniforms:this.uniforms,layout,soil:hookSurface(new T.MeshStandardMaterial({color:0xffffff,roughness:.83,metalness:.08}),this.uniforms,false),rock:hookSurface(new T.MeshStandardMaterial({color:0xffffff,roughness:.75,metalness:.08,vertexColors:true}),this.uniforms,true)}
  this.noise=noise;this.placeholder=placeholder;this.textures=[]
  const loader=new T.TextureLoader()
  this.ready=Promise.all([['landMap',landURL],['apronMap',apronURL]].map(async([key,url])=>{const texture=await loader.loadAsync(url);if(this.disposed){texture.dispose();return}texture.flipY=false;texture.colorSpace=T.NoColorSpace;texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter;texture.anisotropy=8;texture.needsUpdate=true;this.textures.push(texture);this.uniforms[key].value=texture}))
  this.concrete=new T.MeshStandardMaterial({color:0x77817d,roughness:.86,metalness:.08})
  this.concrete.onBeforeCompile=shader=>{
   shader.uniforms.coastalWet=this.surface.uniforms.terrainWet
   const code='uniform float coastalWet;varying vec3 coastalConcrete;float ccHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float ccNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(ccHash(i),ccHash(i+vec2(1.,0.)),f.x),mix(ccHash(i+vec2(0.,1.)),ccHash(i+1.),f.x),f.y);}'
   shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 coastalConcrete;').replace('#include <begin_vertex>','#include <begin_vertex>\ncoastalConcrete=(modelMatrix*vec4(position,1.)).xyz;')
   shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+code).replace('#include <color_fragment>',`#include <color_fragment>
    float aggregate=ccNoise(coastalConcrete.xz*.71),wear=ccNoise(coastalConcrete.xz*.036),pore=step(.955,ccHash(floor(coastalConcrete.xz*1.7)));
    diffuseColor.rgb*=.73+.20*wear+.15*aggregate-.16*pore;
    diffuseColor.rgb*=1.-.27*coastalWet;
   `).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(.9,.32,coastalWet*smoothstep(.45,.75,wear));')
  }
  this.concrete.customProgramCacheKey=()=> 'faultline.coastal.concrete.01'
  this.bridge=new T.MeshStandardMaterial({color:0x53656a,roughness:.72,metalness:.55})
  this.bridge.onBeforeCompile=shader=>{
   shader.uniforms.coastalWet=this.surface.uniforms.terrainWet
   const code='uniform float coastalWet;varying vec3 coastalDeck;float cdHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float cdNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(cdHash(i),cdHash(i+vec2(1.,0.)),f.x),mix(cdHash(i+vec2(0.,1.)),cdHash(i+1.),f.x),f.y);}'
   shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 coastalDeck;').replace('#include <begin_vertex>','#include <begin_vertex>\ncoastalDeck=(modelMatrix*vec4(position,1.)).xyz;')
   shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+code).replace('#include <color_fragment>',`#include <color_fragment>
    vec2 panel=floor(coastalDeck.xz/vec2(55.,36.)),grid=mod(coastalDeck.xz,vec2(55.,36.));
    float rust=smoothstep(.61,.91,cdNoise(coastalDeck.xz*.21)+.20*cdNoise(coastalDeck.xz*.67));
    float seam=max(1.-smoothstep(.3,1.1,grid.x),1.-smoothstep(.3,.9,grid.y));
    float steelGrain=cdNoise(coastalDeck.xz*1.4);
    diffuseColor.rgb*=.85+.16*cdHash(panel)+.07*steelGrain;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.11,.047),rust*.18);
    diffuseColor.rgb*=1.-.42*seam;
    diffuseColor.rgb*=1.-.21*coastalWet;
   `).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(.58+rust*.32,.24,coastalWet*.65);')
  }
  this.bridge.customProgramCacheKey=()=> 'faultline.coastal.rusted-deck.02'
  this.steel=new T.MeshStandardMaterial({color:0x3e4c50,roughness:.51,metalness:.68})
  this.ochre=new T.MeshStandardMaterial({color:0x85694b,roughness:.77,metalness:.49})
  this.rail=new T.MeshStandardMaterial({color:0xaaa58c,roughness:.64,metalness:.54})
 }
 update(time,settings){
  this.uniforms.terrainTime.value=time
  this.uniforms.terrainWet.value=settings.weather==='rain'?(settings.intensity??.75):0
  this.uniforms.coastalSnow.value=Math.min(1,groundSnow(settings))
 }
 dispose(){if(this.disposed)return;this.disposed=true;for(const m of [this.surface.soil,this.surface.rock,this.concrete,this.bridge,this.steel,this.ochre,this.rail])m.dispose();for(const t of [this.surface.layout,this.noise,this.placeholder,...this.textures])t.dispose()}
}
export function oceanMaterial(mask){
 const noise=noiseTexture(),uniforms={noiseMap:{value:noise},coastalTime:{value:0},coastalWet:{value:0},coastalSnow:{value:0},coastalWind:{value:new T.Vector3(1,0,.75)},coastalShore:{value:mask},coastalSize:{value:new T.Vector2(W,H)}}
 const material=new T.MeshStandardMaterial({color:0xffffff,roughness:.27,metalness:.28})
 const code=`
 uniform sampler2D noiseMap,coastalShore;uniform vec2 coastalSize;uniform float coastalTime,coastalWet,coastalSnow;uniform vec3 coastalWind;varying vec2 oceanXZ;
 float cN(vec2 p){return texture2D(noiseMap,p/256.).r;}
 float cFB(vec2 p){return cN(p)*.48+cN(p*2.41)*.26+cN(p*5.73)*.15+cN(p*13.)*.11;}
 float cBand(float d,float a,float b){return 1.-smoothstep(a,b,abs(d));}
 ${sunChartSampling.replaceAll("terrainTime","coastalTime")}
 `
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms)
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\n'+code+'\n'+oceanWaveShader).replace('#include <begin_vertex>','#include <begin_vertex>\noceanXZ=position.xz;transformed.y+=oceanWaveHeight(position.xz,coastalWind,coastalTime);')
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+code)
  shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
   {
   vec2 p=vec2(oceanXZ.x,oceanXZ.y-coastalSize.y*.5),direction=coastalWind.xy;float t=coastalTime*.48;
   float a=cFB(p*vec2(.015,.021)+direction*(-.19*t)+vec2(0.,.35*t));
   float b=cFB(p*vec2(.042,.096)+vec2(-.54*t,a*2.+t*.52));
   float x=cFB(p*vec2(.073,.33)+vec2(-.32*t,t*.71+a));
   normal=normalize(mat3(viewMatrix)*normalize(vec3((a-.5)*.31,1.,(b-.5)*.29+(x-.5)*.13)));
   }
  `)
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
   vec2 p=vec2(oceanXZ.x,oceanXZ.y-coastalSize.y*.5),direction=coastalWind.xy;float t=coastalTime*.48;
   float drift=cFB(p*vec2(.015,.021)+direction*(-.19*t)+vec2(0.,.35*t));
   float q=cFB(p*vec2(.042,.096)+vec2(-.54*t,drift*2.+t*.52));
   float chop=cFB(p*vec2(.073,.33)+vec2(-.32*t,t*.71+drift));
   vec4 shore=texture2D(coastalShore,clamp(oceanXZ/coastalSize,vec2(0.),vec2(1.)));
   float bank=shore.g*(.34+.66*smoothstep(.34,.73,chop+.21*(q-.42)));
   float white=cFB(vec2(p.x*.035,p.y*.45)+.73*cFB(p*.033)-coastalTime);
   float foam=bank;
   vec3 oldColour=mix(vec3(.022,.088,.122),vec3(.069,.413,.467),smoothstep(.30,.76,drift*.5+q*.34+chop*.16));
   oldColour+=vec3(.19,.37,.40)*smoothstep(.68,.86,chop)*(.26+drift);
   oldColour+=vec3(.39,.61,.69)*foam;
   float beam=coastalSun(oceanXZ);
   float clearLight=(1.-coastalWet)*(1.-coastalSnow*.36);
   oldColour*=mix(vec3(1.),vec3(1.13,1.28,1.175),clearLight);
   oldColour+=vec3(.72,.98,.985)*smoothstep(.62,.8,white)*.76*clearLight;
   oldColour+=vec3(1.,.792,.444)*.66*beam*smoothstep(.34,.748,white)*clearLight;
   oldColour*=mix(vec3(1.),vec3(.632,.752,.925),coastalWet*.57);
   oldColour=min(oldColour,vec3(4.));
   outgoingLight=pow(max(vec3(.001),oldColour),vec3(2.2));
   ${combatPointLights}
   #include <opaque_fragment>
  `)
 }
 material.customProgramCacheKey=()=> 'coastal.03.3.mineral-water.physical-scale.4'
 material.addEventListener('dispose',()=>noise.dispose())
 return {material,uniforms}
}
