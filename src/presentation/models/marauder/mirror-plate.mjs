import {Vector2} from 'three'

// 02D vertex contract: x = ordinary / convertible / permanent seam (0/1/2),
// y = wearer's right / no impact / left (-1/0/+1). The last two components
// are an unfolded shoulder map. Unlike the enamel UVs it spans the bevels.
const panel = /* glsl */ `
  vMirrorPanel = mirrorPanel;
  if (abs(mirrorPanel.y) < .5) {
    // Secondary panels have no impact patch. Give them broad waves in
    // bind space so the finish follows the legs through the walk cycle.
    vMirrorPanel.zw = vec2(position.x+.31*position.z, position.y-.73*position.z)*5.;
  } else {
    // The underside joins the front and rear ends of the unfolded map.
    // Keep the sign for orientation, but fade out its duplicate wave origin.
    vMirrorPanel.y *= .1+.9*smoothstep(-.7,-.12,normal.y);
  }
`

// Supplement the field's low-resolution probe with an analytic distant sky.
// Only the reflection ray is in world space. No per-soldier render pass and
// no sampling of scene colour, terrain, projectiles or actors behind fog.
const optics = /* glsl */ `
varying vec4 vMirrorPanel;
uniform float plateEquipped;
uniform float plateClock;
uniform vec2 plateAge;
uniform vec2 plateSector;

vec3 plateHorizon(vec3 ray, float px, vec3 skyTint, vec3 groundTint) {
  float az = atan(ray.x,ray.z+.00001);
  float fine = 1.-smoothstep(.045,.24,px);
  float ridge = .32+.072*sin(3.*az+.5)+.034*sin(9.*az);
  ridge += fine*(.012*sin(22.*az+.7)+.007*sin(59.*az));
  float y = ray.y-ridge;
  float edge = .009+.28*px;
  float sky = smoothstep(-edge,edge,y);

  // Bright, low clouds and silver grazing reflections over a black bank.
  // Band-limit only the small streaks so the dark silhouette survives at 1x.
  float cloud = ray.y-.70-.10*ray.x+.067*sin(6.*ray.x+2.*ray.z);
  float strip = cloud/(.080+.20*px);
  float wisps = cloud+.17+.033*sin(14.*ray.z+ray.x);
  vec3 upper = mix(vec3(.88,.94,1.04),vec3(.12,.19,.32),smoothstep(.0,.55,y));
  upper += vec3(.78,.82,.87)*exp(-strip*strip);
  upper += vec3(.58)*fine*exp(-650.*wisps*wisps);
  vec3 lower = mix(vec3(.002,.004,.008),vec3(.075,.083,.108),smoothstep(.32,1.30,-y));
  float bank = ray.y+.87+.07*sin(4.*az);
  lower += vec3(.24,.24,.26)*exp(-82.*bank*bank);
  return mix(lower*groundTint,upper*skyTint,sky);
}
`

// This hook runs after the shared paint/normal maps. Recover the original
// surface normal and discard enamel scratches and colour ONLY on mirror metal.
// Evaluate derivatives before the panel branch, including at material edges.
const surface = /* glsl */ `
bool plateActive = vMirrorPanel.x > 1.5 || (plateEquipped > .5 && vMirrorPanel.x > .5);
vec2 plateUV = vMirrorPanel.zw;
vec2 plateDx = dFdx(plateUV), plateDy = dFdy(plateUV);
vec3 plateQx = dFdx(-vViewPosition), plateQy = dFdy(-vViewPosition);
float platePixel = min(.38,max(length(plateDx),length(plateDy)));
float plateCrest = 0., plateCore = 0., plateHeat = 0.;
if (plateActive) {
  float side = sign(vMirrorPanel.y);
  bool seam = plateEquipped < .5;
  diffuseColor.rgb = seam ? vec3(.45,.48,.53) : vec3(.944,.966,.994);
  totalEmissiveRadiance = vec3(0.);
  metalnessFactor = 1.;
  roughnessFactor = seam ? .13 : .067;
  normal = nonPerturbedNormal;

  // Use the map's cotangent basis. The same expanding wave follows a lip
  // and an inward or outward fold even when the two shoulders are mirrored.
  vec3 xAxis = cross(plateQy,normal), yAxis = cross(normal,plateQx);
  vec3 gradU = xAxis*plateDx.x+yAxis*plateDy.x;
  vec3 gradV = xAxis*plateDx.y+yAxis*plateDy.y;
  float invScale = inversesqrt(max(1e-12,max(dot(gradU,gradU),dot(gradV,gradV))));
  float t = plateClock+1.61*side;
  vec2 uv = plateUV;
  vec2 slope = vec2(.041*sin(3.3*uv.x+2.6*uv.y-1.79*t),
                    .059*cos(4.1*uv.y-1.5*uv.x+1.63*t));
  // A shallow changing curvature reads across the entire top facet, even at
  // the smallest tactical sizes. Keep the physical silhouette unchanged.
  slope += .135*clamp(uv,vec2(-1.),vec2(1.));
  if (seam) slope *= .55;

  float age = side < 0. ? plateAge.x : plateAge.y;
  float exposed = smoothstep(.12,.96,abs(vMirrorPanel.y));
  if (!seam && exposed > 0. && age < 1.) {
    // Rounded L-infinity distance with an analytic gradient. Corners curve
    // progressively as the three crests move away from the square contact.
    vec2 p = abs(uv);
    float box = max(p.x,p.y);
    float radius = .028+.16*smoothstep(.04,.70,box);
    float blend = max(0.,radius-abs(p.x-p.y));
    float distanceToHit = box+.25*blend*blend/radius;
    float k = clamp(.5+.5*(p.x-p.y)/radius,0.,1.);
    vec2 gradient = sign(uv)*vec2(k,1.-k);
    float reach = .090 + age*(1.84-.46*age);
    vec3 fronts = vec3(reach)-vec3(0.,.247,.494);
    float width = max(.036,.50*platePixel);
    vec3 d = (distanceToHit-fronts)/width;
    vec3 bands = exp(-d*d)*smoothstep(vec3(.01),vec3(.09),fronts)*vec3(1.,.82,.60);
    float fade = exposed*(1.-smoothstep(.52,1.,age))*min(1.,.14/width);
    plateCrest = dot(bands,vec3(1.))*fade;
    slope += gradient*.63*dot(bands,d)*fade;

    // At normal RTS distance a shoulder spans only a few pixels. Filter
    // the mouth and ember separately, leaving a black square after ignition.
    float core = max(.073,.80*platePixel);
    float aa = max(.006,.43*platePixel);
    plateCore = exposed*(1.-smoothstep(core-aa,core+aa,box))*(1.-smoothstep(.28,.59,age));
    slope -= gradient*.21*plateCore;
    // The snapshot gives a sector, not the shooter's location. A short
    // taper on the metal ends at the pit. It never continues through it.
    float sector=side<0. ? plateSector.x : plateSector.y;
    vec2 entry=normalize(vec2(1.-abs(sector)+.12,sector+.085));
    vec2 point = (uv-entry*.32*core)/(.49*core);
    plateHeat = exposed*exp(-dot(point,point))*(1.-smoothstep(.035,.25,age));
    float along=dot(uv,entry);
    float crossDistance=dot(uv,vec2(-entry.y,entry.x))/max(.014,.38*platePixel);
    float streak=exp(-crossDistance*crossDistance)*smoothstep(0.,.06,along)
      *(1.-smoothstep(.1,.78,along))*(1.-smoothstep(0.,.21,age));
    plateHeat += .64*exposed*streak;
  }
  normal = normalize(normal+(slope.x*gradU+slope.y*gradV)*invScale);
}
`

const reflection = /* glsl */ `
#if defined(RE_IndirectSpecular)
  if (plateActive) {
    vec3 ray = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal),viewMatrix);
    vec3 skyTint=vec3(1.),groundTint=vec3(1.);
    #if NUM_HEMI_LIGHTS > 0
      skyTint=clamp(vec3(.52)+.42*hemisphereLights[0].skyColor,vec3(.55),vec3(1.3));
      groundTint=clamp(vec3(.62)+.42*hemisphereLights[0].groundColor,vec3(.63),vec3(1.2));
    #endif
    vec3 horizon = plateHorizon(ray,platePixel,skyTint,groundTint);
    radiance = .014*radiance+horizon;
  }
#endif
`

// Keep this inside the material, ahead of the casualty pass and tone map.
// Opacity, fog, shadows, cloak, coverage and burn-through remain stage-owned.
const contact = /* glsl */ `
if (plateActive) {
  outgoingLight += vec3(1.04,1.21,1.45)*plateCrest;
  outgoingLight = mix(outgoingLight,vec3(.002,.003,.005),plateCore);
  outgoingLight += vec3(4.4,1.62,.34)*plateHeat;
}
`

const recovery=.44

/** Attach once per suit instance, after installing its enamel shader. */
export function attachMirrorPlate(material,unitId=0) {
  const active={value:0}, clock={value:0}, age={value:new Vector2(1,1)}
  const sector={value:new Vector2()}
  const phase=((unitId*.61803398875)%1)*9.7
  let right=-Infinity,left=-Infinity
  const enamel=material.onBeforeCompile
  const key=material.customProgramCacheKey()
  material.customProgramCacheKey=()=>key+'|mirror-02d-v1'
  material.onBeforeCompile=function(shader,renderer){
    enamel.call(this,shader,renderer)
    shader.uniforms.plateEquipped=active
    shader.uniforms.plateClock=clock
    shader.uniforms.plateAge=age
    shader.uniforms.plateSector=sector
    shader.vertexShader='attribute vec4 mirrorPanel; varying vec4 vMirrorPanel;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\n'+panel)
    shader.fragmentShader=optics+shader.fragmentShader
      .replace('#include <lights_physical_fragment>',surface+'\n#include <lights_physical_fragment>')
      .replace('#include <lights_fragment_maps>','#include <lights_fragment_maps>\n'+reflection)
      .replace('#include <opaque_fragment>',contact+'\n#include <opaque_fragment>')
  }

  return {
    equip(enabled){
      active.value=enabled?1:0
      if(!enabled){
        right=left=-Infinity
        age.value.set(1,1)
      }
    },
    absorb(time,side){
      if(!active.value)return
      // Use the supplied sector only. Axial shots disturb the older side.
      const entry=side==='back'?-1:side==='front'?1:0
      if(side==='left'||(side!=='right'&&left<right)){
        left=time
        sector.value.y=entry
        age.value.y=0
      }else{
        right=time
        sector.value.x=entry
        age.value.x=0
      }
    },
    update(time){
      clock.value=time+phase
      // Event time can lead the interpolated presentation by one sim tick.
      age.value.set(Math.min(1,Math.max(0,(time-right)/recovery)),
                    Math.min(1,Math.max(0,(time-left)/recovery)))
    },
  }
}
