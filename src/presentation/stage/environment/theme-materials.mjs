import {terrainLab} from '../../../domain/shared.ts'
import {isAtlasStyle} from './atlas-biomes.mjs'
import {AtlasMaterials} from './atlas-materials.mjs'
import {placeUnderSnow} from './storm/snowdrift.mjs'

// Extend just the dry substrate of the original ground shaders. The existing
// shader owns atmospheric light, rain film, snow, tracks and the depth pass.
// All pattern coordinates below are in world units, independent of the camera.
const textureTools=`
vec3 siteRandom(vec2 cell){
  vec3 h=fract(cell.xyx*vec3(.1031,.1030,.0973));
  h+=dot(h,h.yxz+33.33);
  return fract((h.xxy+h.yxx)*h.zyx);
}
float siteFootprint(vec2 p){
  return max(length(dFdx(p)),length(dFdy(p)));
}
vec3 siteNormal(vec3 n,vec3 p,float height){
  vec3 dx=dFdx(p),dy=dFdy(p),a=cross(dy,n),b=cross(n,dx);
  float det=dot(dx,a);
  vec3 grad=sign(det)*(a*dFdx(height)+b*dFdy(height))/max(abs(det),.0001);
  return normalize(n-grad);
}
`

// Scatter individual leaves in two independently warped bands. No two leaves
// in a tuft share a pivot, and the worn portions expose the dark soil.
const jungle=`
vec2 forestLeaf(vec2 v,float width,float blur){
  float edge=abs(v.y+.28*v.x*v.x);
  float blade=width*max(0.,1.-v.x*v.x);
  float mask=1.-smoothstep(blade-blur,blade+blur,edge);
  mask*=1.-smoothstep(.8,1.,abs(v.x));
  return vec2(mask,mask*(1.-smoothstep(.005,.048+blur,edge)));
}
vec2 forestBlade(vec2 p,float blur){
  vec3 r=siteRandom(floor(p));
  vec2 v=fract(p)-.5-(r.xy-.5)*.44;
  vec2 axis=normalize(r.yz-.5+vec2(.0001));
  v=mat2(axis.x,-axis.y,axis.y,axis.x)*v*(3.43+1.76*r.x);
  return forestLeaf(v,.17+.19*r.y,blur)*smoothstep(.12,.81,r.z);
}
vec4 siteFinish(vec2 p,float traffic){
  float px=siteFootprint(p);
  vec2 q=p*vec2(.0046,.0064);
  float loam=wetNoise(q+vec2(52.1,-18.4));
  float mulch=wetNoise(p*.027+1.61*loam);
  float leafBed=wetNoise(p*.098+.81*mulch);
  float crumb=wetNoise(p*.44);
  float fines=wetNoise(p*.914);
  float path=abs(wetNoise(q+.34*mulch+.07*leafBed)-.49);
  float border=path+.13*(mulch-.5)+.15*(leafBed-.5)+.10*(crumb-.5);
  float growth=smoothstep(.015,.17,border-.13*traffic);
  float grain=.154*(crumb-.5)+.10*(fines-.5)+.075*(leafBed-.5);
  vec3 humus=mix(vec3(.215,.16,.117),vec3(.443,.339,.239),.56*loam+.44*mulch);
  humus+=grain*.8+vec3(.067,.05,.028)*(1.-smoothstep(.01,.085,path));
  float gravel=smoothstep(.79,.94,.71*crumb+.29*fines+.12*(leafBed-.5));
  humus=mix(humus,vec3(.38,.361,.308)+grain,.78*gravel);
  float density=.39*loam+.34*mulch+.27*leafBed;
  vec3 moss=mix(vec3(.060,.139,.112),vec3(.195,.340,.201),smoothstep(.15,.87,density));
  vec2 leaves=vec2(.106,.024);
  if(px<3.){
    vec2 warp=vec2(mulch-.5,wetNoise(p*.031+7.1)-.5);
    vec2 broad=forestBlade(p*.054+.69*warp,px*.121);
    vec2 fine=forestBlade(mat2(.84,.543,-.543,.84)*p*.101-.82*warp,px*.182);
    leaves=mix(max(broad,fine*.83),leaves,smoothstep(.72,2.5,px));
  }
  moss=moss*(.87+.29*leaves.x+.16*leaves.y)+grain*.55;
  moss+=vec3(.056,.048,.008)*smoothstep(.68,.85,mulch);
  return vec4(mix(humus,moss,growth),.26*crumb+.19*gravel+growth*(.32*leaves.x+.09*leaves.y+.42));
}
`

// Ordinary maps use only the wind-shaped substrate. All paving and
// thresholds are geometry in the industrial section of the dual-site lab.
const {angle,scale}=terrainLab.road
const industrial=`
const vec2 crossLane=vec2(${Math.cos(angle).toFixed(8)},${Math.sin(angle).toFixed(8)});
vec4 siteFinish(vec2 p,float traffic){
  vec2 yard=vec2(dot(p,crossLane),dot(p,vec2(-crossLane.y,crossLane.x)));
  float px=siteFootprint(p);
  float detail=1.-smoothstep(1.6,4.,px);
  float grain=wetNoise(yard*.583);
  float dust=wetNoise(yard*.017);
  float fine=wetNoise(yard*.192);
  float grit=.087*(grain-.5)+.057*(fine-.5)+.095*(dust-.5);

  // The two branching ripple frequencies follow the pale material study.
  vec2 wind=yard/${scale.toFixed(4)};
  float along=dot(wind,vec2(.581,-.814));
  float across=dot(wind,vec2(-.814,-.581));
  float eddy=wetNoise(vec2(along*.085,across*.061));
  float shelter=wetNoise(vec2(along*.024,across*.054)+15.73);
  float warp=1.4*sin(.068*wind.x-.059*wind.y)+.9*cos(.117*wind.y+.057*wind.x);
  float phase=.82*(across+warp+2.1*dust+2.23*eddy+4.4*shelter+.27*fine);
  float splitPhase=sin(-.165*wind.y-.16*wind.x+2.86*eddy);
  float ridge=.5+.5*sin(phase+.34*splitPhase);
  float splitRidge=.5+.5*cos(1.51*phase+2.26*splitPhase+.32*warp+eddy);
  float windExposure=smoothstep(.26,.73,.65*shelter+.35*dust);
  float relief=(ridge*ridge*(.14+.84*windExposure)+.48*splitRidge*splitRidge*(1.-windExposure))*detail;
  vec3 powder=vec3(.355,.407,.481)+grit*.77+.071*relief;

  return vec4(powder,relief*1.04);
}
`

// For Storm and Coastal the ground shader composes its own lit colour.
// Mix before the original frost/track equations. Retain the original rock
// faces, submerged land and pool reflections rather than shading the water.
const surveyedFinish=`
  vec4 finishSample=siteFinish(world.xz,road);
  float finishWeight=smoothstep(-30.,-13.,world.y)*(1.-slope);
  vec3 facet=siteNormal(N,world,finishSample.a);
  float litFacet=max(0.,dot(light,facet));
  vec3 diffuseSky=mix(vec3(.68,.76,.84),vec3(.65,.77,.9),rainy);
  vec3 diffuseSun=mix(vec3(1.16,1.06,.89),vec3(.90,.97,1.04),rainy);
  vec3 finishLit=finishSample.rgb*(diffuseSky*.79+diffuseSun*litFacet*rockLit*(.44+.38*sun));
  finishLit*=.78+.22*rockLit;
  finishLit*=1.-.16*rainy-.13*film;
  finishLit+=vec3(.095,.118,.145)*pow(max(0.,dot(facet,H)),24.)*rockLit*(.24+.76*rainy);
  colour=mix(colour,finishLit,finishWeight*(.956-.23*film-.61*pool));
`

// Continue the slate bedding into the host cliff. Give its shadowed
// faces cool bounce light, with moss confined to the fractured shelves.
const forestRock=`
  if(slope>.05){
    vec2 wallUV=vec2(.79*world.x+.42*world.z,world.y);
    float fault=wetNoise(world.xz*.028)*25.+wetNoise(wallUV*.062)*7.;
    vec2 fold=vec2(wallUV.x,wallUV.y+fault+.13*wallUV.x);
    float fracture=wetNoise(fold*vec2(.032,.112));
    float vein=wetNoise(fold*vec2(.087,.225));
    float grain=wetNoise(wallUV*.43);
    float strataLight=.39+.25*grain+.42*fracture+.30*vein;
    vec3 bounce=vec3(.081,.09,.094)*strataLight;
    vec3 ledge=colour*vec3(.90,.88,.76)+bounce*(1.-.73*nl*rockLit)*(1.-.42*rainy);
    float mossBed=smoothstep(.50,.79,.63*wetNoise(wallUV*.039)+.37*grain)*smoothstep(.1,.68,N.y);
    ledge=mix(ledge,vec3(.13,.23,.105)*(.67+.36*rockLit+.36*grain),mossBed*.56);
    colour=mix(colour,ledge,slope*smoothstep(-36.,-20.,world.y));
  }
`

// The original training floor uses standard Three.js illumination.
const flatFinish=`
  vec4 finishSample=siteFinish(terrainWorld.xz,max(site.r,site.a));
  vec3 dyed=pow(max(vec3(.004),finishSample.rgb),vec3(2.2));
  diffuseColor.rgb=mix(diffuseColor.rgb,dyed*(1.-.19*terrainWet),.973-.35*puddle);
  normal=normalize(mat3(viewMatrix)*siteNormal(inverseTransformDirection(normal,viewMatrix),terrainWorld,finishSample.a));
`

function themedMaterial(base,style,flat){
  const copy=base.clone()
  // Three resets MeshStandardMaterial.defines in copy(), including the
  // dedicated physical snow bed used only in the bay.
  copy.defines={...base.defines}
  const library=textureTools+(style==='tree'?jungle:industrial)
  copy.onBeforeCompile=(shader,renderer)=>{
    base.onBeforeCompile(shader,renderer)
    if(flat){
      shader.fragmentShader=shader.fragmentShader
        .replace('#include <shadowmap_pars_fragment>',library+'\n#include <shadowmap_pars_fragment>')
        .replace('#include <clearcoat_normal_fragment_begin>',flatFinish+'\n#include <clearcoat_normal_fragment_begin>')
    }else{
      shader.fragmentShader=placeUnderSnow(shader.fragmentShader
        .replace('vec3 coastalColour(',library+'\nvec3 coastalColour('),surveyedFinish+(style==='tree'?forestRock:''))
    }
  }
  copy.customProgramCacheKey=()=>base.customProgramCacheKey()+'.site.'+style
  return copy
}

export class ThemeMaterials {
  constructor(surface){
    this.surface=surface
    this.flat=!surface.ground&&!surface.materials.surface
    this.original=surface.ground?.soilMaterial??surface.floor.material
    this.meshes=[]
    const root=surface.ground?.root??surface.floor
    root.traverse(node=>{
      if(node.isMesh&&node.material===this.original)this.meshes.push(node)
    })
    this.variants=new Map()
  }
  set(style,textures,source=null){
    if(isAtlasStyle(style)){
      this.atlas??=new AtlasMaterials(this.surface,this.meshes,this.original)
      this.atlas.set(style,textures,source)
      return
    }
    this.atlas?.bind(false)
    let material=this.original
    if(style==='tree'||style==='road'){
      if(!this.variants.has(style))this.variants.set(style,themedMaterial(this.original,style,this.flat))
      material=this.variants.get(style)
    }
    for(const mesh of this.meshes)mesh.material=material
  }
  dispose(){
    this.set(null)
    this.atlas?.dispose()
    // Textures, shadow depth and wind uniforms still belong to the base map.
    for(const material of this.variants.values())material.dispose()
    this.variants.clear()
    this.meshes.length=0
  }
}
