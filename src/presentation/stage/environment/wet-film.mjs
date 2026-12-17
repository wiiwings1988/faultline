import * as T from 'three'

// Use the integrated prevailing wind for slow motion on the surface. The
// puddle outlines themselves never move with wind, time, or the camera.
export function filmUniforms(){return {filmDrift:{value:new T.Vector2()},standingWater:{value:0}}}

// Rain sets an equilibrium, not the visible water level. The first part
// of the supply wets the bed and can survive a brief break in the rain.
const heavyRain=.60,downpour=.85,soilCapacity=.18
function targetLevel(amount){
 if(amount<heavyRain)return 0
 if(amount<downpour)return .14+.50*(amount-heavyRain)/(downpour-heavyRain)
 return .64+.36*(amount-downpour)/(1-downpour)
}
export class PuddleState {
 constructor(){this.reset()}
 reset(){this.stored=0;this.lastTime=null}
 get level(){return Math.max(0,this.stored-soilCapacity)}
 update(time,{weather,intensity}){
  if(this.lastTime!==null&&time<this.lastTime)this.reset()
  const dt=this.lastTime===null?0:time-this.lastTime
  this.lastTime=time
  if(weather==='snow'||weather==='sand'){this.stored=0;return 0}
  if(dt===0)return this.level
  const rain=weather==='rain'?intensity:0
  const target=rain>=heavyRain?soilCapacity+targetLevel(rain):0
  // Integrate only match seconds. Both directions clamp to the current
  // target, so a slider change or skipped frame cannot overshoot it.
  if(this.stored<target){
   const inflow=.02+.16*(rain-heavyRain)+.10*Math.max(0,rain-downpour)
   this.stored=Math.min(target,this.stored+inflow*dt)
  }else{
   const outflow=(1-.4*rain)/30
   this.stored=Math.max(target,this.stored-outflow*dt)
  }
  return this.level
 }
}
export function setFilmDrift(uniforms,settings,travel){
 const a=settings.windDirection*Math.PI/180
 uniforms.filmDrift.value.set(Math.cos(a)*travel*.065,Math.sin(a)*travel*.065)
}

// Shared by the terrain, the reflection pass and the rain contact mask.
// These functions must also compile in the rain vertex shader.
export const waterFilm=`
uniform vec2 filmDrift;
uniform float standingWater;
vec3 rainCover(vec2 p,float depression,float hard){
 float amount=standingWater;
 float surface=terrainWet*(.23+.77*smoothstep(.31,.54,depression+.014*hard));
 if(amount<.001)return vec3(surface,0.,0.);
 // Connected shallow basins and smaller pockets of standing water use
 // different scales. Keep high ground between them, even at full rain.
 vec2 warp=vec2(wetNoise(p*.016),wetNoise(p.yx*.021+28.))-.5;
 vec2 q=mat2(.91,.415,-.415,.91)*(p+32.*warp);
 float basin=.64*wetNoise(q*vec2(.010,.017))+.36*wetNoise(q*.031+17.);
 float pocket=wetNoise(q*vec2(.047,.062)+warp*.83);
 float hollow=max(.54*depression+.46*basin,.50*depression+.5*pocket-.093);
 float level=hollow+.014*hard-(.618-.12*amount);
 float fill=smoothstep(.015,.87,amount);
 float pool=fill*smoothstep(-.012,.019,level);
 float shore=fill*smoothstep(-.061,-.016,level)*(1.-smoothstep(-.01,.017,level));
 return vec3(surface,pool,shore);
}
vec2 waterSlope(vec2 p){
 vec2 warp=vec2(wetNoise(p*.032),wetNoise(p.yx*.026+43.))-.5;
 vec2 path=p+warp*6.-filmDrift;
 float longWave=wetNoise(path*vec2(.054,.218)+vec2(.041,.167)*terrainTime);
 float chop=wetNoise(mat2(.87,.49,-.49,.87)*path*.153-vec2(.22,.067)*terrainTime);
 float grain=wetNoise(p*.42+vec2(.23,-.29)*terrainTime);
 return vec2(.69*chop+.31*grain-.5,.76*longWave+.24*grain-.5)*(.32+.68*terrainWet);
}

// Display-space sky return. Flat pools see a cooler, clearer opening
// between clouds. Rougher chips pick out smaller, irregular highlights.
vec3 rainSky(vec2 p,vec3 N,vec3 eye,vec3 key,float shadow,vec2 cover){
 vec2 ripple=waterSlope(p);
 float film=cover.x,pool=cover.y;
 vec3 waterN=normalize(mix(N,vec3(0.,1.,0.),.32*film+.59*pool)
   +vec3(ripple.x,0.,ripple.y)*(.27-.135*pool));
 vec3 ray=reflect(-eye,waterN);
 float fresnel=pow(1.-clamp(dot(eye,waterN),0.,1.),4.);
 float cloud=wetNoise(p*.0067+ray.xz*2.4+vec2(0.,terrainTime*.019));
 float sky=smoothstep(.14,.93,ray.y);
 vec3 skylight=mix(vec3(.20,.29,.37),vec3(.57,.72,.84),sky*(.52+.48*cloud));
 vec3 opening=normalize(vec3(key.x*.17,.65,-.74));
 float silver=smoothstep(.978,.9997,dot(ray,opening));
 float glint=pow(max(0.,dot(reflect(-eye,N),key)),29.);
 vec3 reflection=skylight*(.11*film+.19*pool+fresnel*.36*film);
 reflection+=vec3(.77,.89,.98)*(silver*(.075*film+.082*pool)*(.36+.64*cloud)+glint*.21*film);
 return reflection*(.36+.64*shadow);
}
`

// A real metal deck has its own geometry and PBR material. Keep the
// original seams and markings, and add a patchy glossy top coat when wet.
export function wetDeck(material,uniforms){
 const previous=material.onBeforeCompile
 const key=material.customProgramCacheKey()
 material.onBeforeCompile=(shader,renderer)=>{
  previous.call(material,shader,renderer)
  const {terrainWet,terrainTime,filmDrift,standingWater,noiseMap}=uniforms
  Object.assign(shader.uniforms,{terrainWet,terrainTime,filmDrift,standingWater,noiseMap})
  shader.vertexShader=shader.vertexShader
   .replace('#include <common>','#include <common>\nvarying vec3 plateWorld;')
   .replace('#include <begin_vertex>','#include <begin_vertex>\nplateWorld=(modelMatrix*vec4(position,1.)).xyz;')
  shader.fragmentShader=shader.fragmentShader
   .replace('#include <common>',`#include <common>
    uniform sampler2D noiseMap;
    uniform float terrainWet,terrainTime;
    varying vec3 plateWorld;
    float wetNoise(vec2 p){return texture2D(noiseMap,p/256.).r;}
    ${waterFilm}`)
   .replace('#include <shadowmap_pars_fragment>','#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>')
   .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
    float coat=terrainWet*smoothstep(.2,.76,wetNoise(plateWorld.xz*.034)+.18*wetNoise(plateWorld.xz*.24));
    roughnessFactor=mix(roughnessFactor,.23,coat);`)
   .replace('#include <opaque_fragment>',`
    #if NUM_DIR_LIGHTS > 0
     if(terrainWet>.001){
      vec3 worldN=inverseTransformDirection(normal,viewMatrix);
      vec3 eye=inverseTransformDirection(vec3(0.,0.,1.),viewMatrix);
      vec3 keyDir=inverseTransformDirection(directionalLights[0].direction,viewMatrix);
      vec3 sheen=rainSky(plateWorld.xz,worldN,eye,keyDir,getShadowMask(),vec2(coat,.32*coat));
      outgoingLight+=sheen*vec3(.22,.27,.32)*smoothstep(.48,.94,worldN.y);
     }
    #endif
    #include <opaque_fragment>`)
 }
 material.customProgramCacheKey=()=>key+'.raincoat.1'
 return material
}
