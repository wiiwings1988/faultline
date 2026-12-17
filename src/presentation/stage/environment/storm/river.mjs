import {oceanMaterial,sunChartSampling} from '../coastal/materials.mjs'
import {createWindUniforms,updateWindUniforms,windShader} from '../weather/wind-shader.mjs'
import {stormNoise,stormSun} from './materials.mjs'

// Two overlapping periods let streaks follow a curved current without
// stretching indefinitely or jumping when an advection period ends.
const riverSampling=`
varying vec4 riverData;
${windShader}
// Along the margin the main current shears past slower water. Curling
// around local pressure maxima gives pockets of reverse flow at the bank.
vec2 bankEddy(vec2 p,float time){
 vec2 q=p*.008+time*vec2(.031,-.013);
 vec2 d=vec2(.106,0.);
 vec2 curl=vec2(cN(q+d.yx)-cN(q-d.yx),cN(q-d.xy)-cN(q+d.xy));
 return curl*95.;
}
vec2 riverAdvection(vec2 p,vec2 velocity,float t){
 float phase=fract(t/2.8),other=fract(phase+.5);
 float w=abs(2.*phase-1.);
 vec2 a=p-velocity*(2.8*(phase-.5));
 vec2 b=p-velocity*(2.8*(other-.5))+vec2(172.4,58.1);
 float a1=cFB(a*vec2(.019,.024)+vec2(.03,-.046)*t);
 float b1=cFB(b*vec2(.019,.024)+vec2(.03,-.046)*t);
 float a2=cFB(a*.110+vec2(a1*2.,.24*t));
 float b2=cFB(b*.110+vec2(b1*2.,.24*t));
 return mix(vec2(a1,a2),vec2(b1,b2),w);
}
`
const current=`
 vec2 downstream=riverData.xy/max(length(riverData.xy),.0001);
 vec2 across=vec2(-downstream.y,downstream.x);
 float depth=max(0.,riverData.z);
 float reach=riverData.w;
 float curl=cFB(p*.016+vec2(-.22,.093)*coastalTime)-.5;
 vec2 turbulence=across*(curl*17.*(1.04-.68*reach));
 vec2 velocity=downstream*mix(7.,32.,reach)+turbulence+bankEddy(p,coastalTime)*(1.-reach);
 vec2 kicked=envParticle(coastalTime,oceanXZ,0.,coastalTime-1.55,vec3(.31,4.1,.015)).xz;
 vec2 flowing=riverAdvection(p-.24*kicked,velocity,coastalTime);
 float slip=flowing.x-.5;
 p+=vec2(6.7*slip,2.1*slip)+turbulence*.46;
`
const banks=`
 // Thin water sheets below the cliff toe, wider streaks where the
 // direction and depth vary. The river mesh goes under the bank.
 float margin=1.-smoothstep(.0,8.5,depth+6.*slip+1.4*curl);
 float wash=smoothstep(.34,.74,.49*flowing.y+.32*chop+.19*q);
 float foam=clamp(.39*bank+margin*(.22+.52*wash)+shore.g*wash*.39,0.,1.);
 foam+=.31*smoothstep(.64,.79,flowing.y)*smoothstep(.43,.68,flowing.x);
 drift=mix(drift,flowing.x,.72);
 q=mix(q,flowing.y,.64);
`
const light=`
 float sunlit=getShadowMask();
 float edge=1.-smoothstep(2.,37.,depth);
 oldColour*=mix(vec3(.72,.78,.90),vec3(1.),reach);
 oldColour+=vec3(.022,.142,.112)*edge*(.24+.76*wash);
 oldColour+=vec3(.13,.25,.29)*smoothstep(.66,.82,flowing.y)*(.26+.53*reach);
 oldColour*=.64+.36*sunlit;
 float glimmer=smoothstep(.63,.80,.50*white+.50*flowing.y);
 oldColour+=vec3(.29,.37,.42)*glimmer*sunlit;
`

export class StormRiver {
 constructor(shoreMask,wind,size){
  this.wind=wind
  const {material,uniforms}=oceanMaterial(shoreMask)
  uniforms.coastalSize.value.set(size.width,size.height)
  this.air=createWindUniforms()
  this.uniforms=uniforms
  this.material=material
  const ocean=material.onBeforeCompile
  material.onBeforeCompile=shader=>{
   ocean(shader)
   Object.assign(shader.uniforms,this.air)
   // The production wave displacement is also the height used by rain.
   shader.vertexShader=shader.vertexShader
    .replace('#include <common>','#include <common>\nattribute vec4 current;varying vec4 riverData;')
    .replace('#include <begin_vertex>','#include <begin_vertex>\nriverData=current;')
   shader.fragmentShader=shader.fragmentShader
    .replace('float cN(vec2 p){return texture2D(noiseMap,p/256.).r;}',stormNoise)
    .replace(sunChartSampling.replaceAll('terrainTime','coastalTime'),stormSun.replaceAll('terrainTime','coastalTime')+riverSampling)
    .replace('#include <shadowmap_pars_fragment>','#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>')
    .replace('float drift=cFB(',current+'\n float drift=cFB(')
    .replace('oceanXZ/coastalSize','(oceanXZ+8.)/(coastalSize+16.)')
    .replace('float foam=bank;',banks)
    .replace('oldColour=min(oldColour',light+'\n oldColour=min(oldColour')
  }
  material.customProgramCacheKey=()=> 'storm.flowing-brine.01'
 }
 update(time,groundUniforms){
  updateWindUniforms(this.air,this.wind,time)
  const u=this.uniforms
  u.coastalWind.value.copy(this.air.envWind.value)
  u.coastalTime.value=time
  u.coastalWet.value=groundUniforms.terrainWet.value
  u.coastalSnow.value=groundUniforms.coastalSnow.value
 }
 dispose(){this.material.dispose()}
}
