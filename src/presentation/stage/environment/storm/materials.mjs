import * as T from 'three'
import {coastalSurfaceSampling} from '../coastal/materials.mjs'
import {driftVertex,snowProfile,snowRelief} from './snowdrift.mjs'
import {filmUniforms} from '../wet-film.mjs'

// The original 03.3 shelf supplies the wet-rock and soil response. The field
// that locates it is unique to this map. Packing the four neighbouring hash
// values at once retains the original bilinear cN() without a 256-cell wrap.
export const stormNoise=`
float cN(vec2 p){
 vec2 f=fract(p-.5);
 uvec2 i=uvec2(ivec2(floor(p-.5)));
 uvec4 q=((i.x+uvec4(0u,1u,0u,1u))*0x045d9f3bu)
        ^((i.y+uvec4(0u,0u,1u,1u))*0x27d4eb2du)^0x00891338u;
 q=(q^(q>>16u))*0x7feb352du;
 q=(q^(q>>15u))*0x846ca68bu;
 vec4 n=vec4((q^(q>>16u))&0x00ffffffu)/16777215.;
 vec2 pair=mix(n.xz,n.yw,f.x);
 return mix(pair.x,pair.y,f.y);
}
`

// One atmospheric field for the river and its banks. Sweep the broken
// bands of late light in world space, with a slow cross-wind drift.
export const stormSun=`
float coastalSun(vec2 world){
 vec2 q=world*vec2(.00113,.00184)+terrainTime*vec2(-.0021,.0012);
 float cloud=cFB(q+vec2(.31*cN(q*2.4),.25));
 float wisp=cFB(world*vec2(.008,.014)+vec2(-.17,.093)*terrainTime);
 float d=cloud+.09*(wisp-.5)+.075*sin(dot(world,vec2(.0044,-.0037))+.13*terrainTime);
 return .19+.81*smoothstep(.435,.656,d);
}
`
const stormCharts=`
uniform sampler2D stormField;
vec4 stormFieldAt(vec2 p){
 vec2 uv=(clamp(p,vec2(0.),coastalMapSize)+8.)/(coastalMapSize+16.);
 return texture2D(stormField,uv);
}
vec2 coastalSiteChart(vec2 p){
 vec2 uv=p/coastalMapSize;
 vec2 warp=vec2(cN(p*.0023+8.),cN(p*.0032-9.))-.5;
 return vec2(1152.,842.)*(uv-vec2(0.,.5)+warp*.032);
}
${stormSun}
vec3 coastalApron(vec2 p){
 vec4 field=stormFieldAt(p);
 float grain=cN(p*.048+vec2(37.2,18.9));
 return vec3(.502+(grain-.5)*.022-field.a*.01,0.,field.a*.78);
}
`
// Keep the production wet-mask formula exactly shared by the surface and
// the full-screen reflection pass, including the weather clock and strength.
const base=coastalSurfaceSampling
export const stormSurfaceSampling=base.slice(0,base.indexOf('void cChart('))
 .replace('float cN(vec2 p){return texture2D(noiseMap,p/256.).r;}',stormNoise)
 +stormCharts+base.slice(base.indexOf('float coastalWetMask('))+`
float stormWetMask(vec3 world){
 vec4 field=stormFieldAt(world.xz);
 float bed=field.b*320.-64.;
 if(bed < -30. || abs(bed-world.y)>3. || field.g>.83)return 0.;
 return coastalWetMask(world.xz)*(1.-smoothstep(.15,.66,field.r))*(1.-field.g);
}
`

// The field controls the larger patches. Each close leaf has its own
// centre, lean, taper and midrib. Fade to the backing fibres on zoom out.
const leafCode=`
vec2 stormBlades(vec2 p,float pixel){
 vec2 q=p/8.,tile=floor(q),local=fract(q);
 float leaf=0.,ridge=0.;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
  vec2 dv=vec2(float(i),float(j));
  vec2 id=tile+dv;
  vec3 r=fract(vec3(id.xyx)*vec3(.1031,.1030,.0973));
  r+=dot(r,r.yxz+33.33);
  r=fract((r.xxy+r.yxx)*r.zyx);
  vec2 d=8.*(local-dv-r.xy);
  float a=6.2831853*r.z;
  vec2 axis=vec2(cos(a),sin(a));
  float s=dot(axis,d)/(3.6+4.4*r.y);
  float v=abs(dot(d,vec2(-axis.y,axis.x))+.85*(r.x-.5)*(1.-s*s));
  float w=(.65+1.15*r.x)*max(0.,1.-abs(s)*abs(s));
  float coverage=(1.-smoothstep(w-pixel,w+pixel,v))*(1.-smoothstep(.88,1.,abs(s)));
  leaf=max(leaf,coverage*(.4+.6*r.y));
  ridge=max(ridge,coverage*(1.-smoothstep(.05,.37+pixel,v)));
 }
 return vec2(leaf,ridge);
}
vec3 stormCover(vec3 p,vec3 soil,vec3 N,float sun,float shadow,float nl,float crust,float grit,float pixel,vec4 field){
 float root=field.r*(1.-field.g)*(1.-field.a);
 if(root<.008)return soil;
 vec2 q=p.xz;
 float patchiness=cFB(q*.062),tuft=cN(q*.183);
 float tone=clamp(.50*patchiness+.27*crust+.23*tuft,0.,1.);
 float edge=root+(tone-.5)*.64+(grit-.5)*.39;
 if(edge<.05)return soil;
 vec2 leaf=vec2(.34,.065);
 if(pixel<2.25)leaf=mix(stormBlades(q,clamp(.43*pixel,.10,.85)),leaf,smoothstep(.95,2.25,pixel));
 float cover=smoothstep(.19,.61,edge+(leaf.x-.32)*.29)*smoothstep(.45,.84,N.y);
 vec3 shade=mix(vec3(.091,.148,.079),vec3(.26,.342,.154),tone);
 shade*=.62+.53*leaf.x+.13*leaf.y+.32*grit;
 shade=mix(shade,shade*vec3(1.29,.95,.74),.56*(1.-smoothstep(.21,.54,root)));
 shade*=.62+.32*shadow+.29*nl*shadow;
 shade*=mix(mix(vec3(.77,.87,1.),vec3(1.17,1.08,.81),sun),vec3(.85,.93,.95),terrainWet);
 shade+=terrainWet*vec3(.05,.08,.104)*leaf.y*shadow;
 return mix(soil,shade,cover);
}
`

const soilDetail=`
 vec4 field=stormFieldAt(world.xz);
 float altitude=field.b*320.-64.;
 float pixel=max(length(dFdx(world.xz)),length(dFdy(world.xz)));
`
const reliefNormal=`
 {
 // Low ridges and embedded chips are sampled in world units. Take the
 // gradient in the local tangent plane, including on near-vertical walls.
 vec3 normalW=inverseTransformDirection(normal,viewMatrix);
 vec2 shelfUv=coastalWorld.xz+coastalWorld.y*vec2(.38,-.46);
 float grainHeight=.76*cN(shelfUv*.152)+.26*cN(shelfUv*.47+18.);
 float shell=abs(cN(shelfUv*.076+.34*grainHeight)-.49);
 float bump=grainHeight-.27*cBand(shell,.003,.036);
 vec3 ex=dFdx(coastalWorld),ez=dFdy(coastalWorld);
 vec3 tangent=cross(ez,normalW),bitangent=cross(normalW,ex);
 float det=dot(ex,tangent);
 vec3 slopeGrad=tangent*dFdx(bump)+bitangent*dFdy(bump);
 vec3 raised=normalW-sign(det)*slopeGrad/max(.0001,abs(det));
 normal=normalize(mat3(viewMatrix)*raised);
 }
`
const cliffCode=`
 // Side faces use world elevation for bedding and discontinuous fissures.
 vec2 face=vec2(world.x*.78+world.z*.46,world.y);
 float belt=face.y+.084*face.x+13.*cN(world.xz*.012)+grit*1.7;
 float cleavage=abs(fract(.034*belt+.32*cFB(face*vec2(.015,.038)))-.5);
 float seam=cBand(cleavage,.008,.074)*smoothstep(.29,.61,crustMix);
 float shelf=smoothstep(.66,.98,N.y);
 float rust=smoothstep(.51,.77,cFB(g*.018)+.14*strata);
 rock*=1.-.38*seam;
 rock+=vec3(.112,.06,.018)*rust*(.17+.83*seam)*(sky+.6*nl);
 rock+=vec3(.051,.076,.025)*shelf*smoothstep(.47,.75,grit)*field.r;
 float watered=1.-smoothstep(-36.,-26.,world.y+2.*crustMix);
 rock=mix(rock,rock*vec3(.53,.70,.77)+vec3(.009,.039,.042)*grit,watered);
 if(rockMode>.5&&abs(world.y-altitude)<3.2&&field.g<.5){
   rock=mix(rock*.93,asphalt*.83,.51);
   rock+=vec3(.089,.106,.117)*sky*rockLit*(1.-smoothstep(1.37,3.14,abs(world.y-altitude)));
 }
 float slope=rockMode>.5?1.:max(1.-smoothstep(.61,.93,N.y),smoothstep(.22,.83,field.g+.23*(crustMix-.5)));
 vec3 colour=mix(asphalt,rock,slope);
`

// Dynamic impressions remain separate from the resting wind-shaped pack.
const snowDetail=`
 vec2 texel=1./vec2(textureSize(stormTracks,0));
 vec2 snowUv=(world.xz-stormSnowArea.xy)/stormSnowArea.zw+.5*texel;
 vec2 contact=texture2D(stormTracks,snowUv).rg;
 vec2 du=vec2(texel.x,0.);
 vec2 dv=vec2(0.,texel.y);
 vec2 trough=vec2(texture2D(stormTracks,snowUv-du).r-texture2D(stormTracks,snowUv+du).r,
                  texture2D(stormTracks,snowUv-dv).r-texture2D(stormTracks,snowUv+dv).r);
 float grounding=1.-smoothstep(1.5,6.,abs(altitude-world.y));
 if(any(lessThan(snowUv,vec2(0.)))||any(greaterThan(snowUv,vec2(1.))))grounding=0.;
 // Only a slight loss of powder under an actual sole. The moving body's
 // shadow is supplied by the shared key light, not by a dark contact disk.
 amount*=1.-grounding*max(.87*contact.r,.10*contact.g);
 crystal*=1.+grounding*(.16*dot(trough,light.xz)-.37*contact.r);
`

// The stage already owns the decoded 03.3 source images. Borrow only the
// texture uniforms. This map has independent placement, puddles and time.
export function makeStormMaterials(coastal,field,snow,size){
 const parent=coastal.materials
 const uniforms={
  ...filmUniforms(),
  landMap:parent.uniforms.landMap,noiseMap:parent.uniforms.noiseMap,
  coastalMapSize:{value:new T.Vector2(size.width,size.height)},stormField:{value:field},
  terrainTime:{value:0},terrainWet:{value:0},coastalSnow:{value:0},stormTracks:snow.uniform,stormSnowArea:snow.area,
  stormPackDepth:{value:0},stormPrevailing:{value:new T.Vector3(1,0,0)}
 }
 function create(rock){
  const source=rock?parent.surface.rock:parent.surface.soil
  const material=source.clone()
  material.onBeforeCompile=shader=>{
   source.onBeforeCompile(shader)
   Object.assign(shader.uniforms,uniforms)
   if(!rock)driftVertex(shader,uniforms,stormNoise)
   // Replace only the shelf-local placement decisions. Retain the original
   // material equations for the mineral bed, wet film, rock and sky return.
   let code=shader.fragmentShader.replace(coastalSurfaceSampling,stormSurfaceSampling+leafCode+snowProfile+'\nuniform sampler2D stormTracks;uniform vec4 stormSnowArea;\n')
   code=code.replace('#include <clearcoat_normal_fragment_begin>',reliefNormal+'\n#include <clearcoat_normal_fragment_begin>')
    .replace('vec2 p=legacyXZ(world.xz),g=',soilDetail+'vec2 p=legacyXZ(world.xz),g=')
    .replace('sunbeam=.36+.59*diagonal+.20*v','sunbeam=.39+.53*coastalSun(world.xz)+.20*v')
    .replace(/float beam=0\.;[\s\S]*?\/\/ 03\.3 basalt faces:/,'// 03.3 basalt faces:')
    .replace(/if\(rockMode>\.5&&world\.y>[\s\S]*?\/\/ Restore 03\.3/,cliffCode+'\n // Restore 03.3')
    .replace('cover*.61','cover*.61*(1.-slope)')
    .replace('if(coastalSnow>.001){',`if(rockMode<.5)colour=stormCover(world,colour,N,sun,rockLit,nl,crustMix,grit,pixel,field);
     if(coastalSnow>.001){`)
    .replace('colour=mix(colour*vec3(.72',snowRelief+snowDetail+'\n colour=mix(colour*vec3(.72')
   if(rock)code=code.replace('oldColour*stageGain','oldColour*stageGain*vColor.rgb')
   shader.fragmentShader=code
  }
  material.customProgramCacheKey=()=>rock?'storm.basalt.02':'storm.soil.02'
  return material
 }
 const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
 depth.onBeforeCompile=shader=>driftVertex(shader,uniforms,stormNoise)
 depth.customProgramCacheKey=()=> 'storm.drift.depth.01'
 return {uniforms,soil:create(false),rock:create(true),depth}
}
