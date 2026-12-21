import * as T from 'three'

// World-oriented distant reflections supplement the existing small field probe.
// A shoulder is often just 10–20 pixels across. Filter the horizon, reflection
// highlights and the square capillary waves at that footprint. No per-unit
// capture: the material has no access to terrain or actors hidden by fog.
const sky = /* glsl */`
vec3 mercurySky(vec3 ray, vec3 skyTint, vec3 groundTint, out float ink) {
  float az = atan(ray.x, ray.z+0.00001);
  float footprint = min(.5, max(length(dFdx(ray)),length(dFdy(ray))));
  // The elevated RTS camera looks into the bright half of a sky probe.
  // Reflect a high distant bank so the dark stripe survives at 12 pixels.
  float ridge = .56 - .26*ray.x*ray.x + .080 * sin(3.0*az+.9) + .026 * sin(8.0*az);
  float detail = 1.-smoothstep(.04,.30,footprint);
  ridge += detail *
           (.010 * sin(29.0*az+.2)+.006*sin(67.0*az));
  float y = ray.y - ridge;
  float edge = .009 + .34*footprint;
  float above = smoothstep(-edge,edge,y);

  // A high cold skylight, a distant bank and a soft ground reflection. The
  // warm low glint is fixed in world space, not a painted dot on the sphere.
  vec3 upper = mix(vec3(.68,.69,.74),vec3(.13,.18,.27),smoothstep(.54,.98,ray.y));
  // Broad broken cloud bank, with enough variation to reveal the curvature.
  float strip = (ray.z-.29+.12*ray.x+.095*sin(5.*ray.x))/(.32+.12*footprint);
  float opening = smoothstep(.55,.87,ray.y);
  upper += vec3(.54,.62,.72)*exp(-strip*strip-.68*ray.x*ray.x)*opening;
  // Lake-like strata below the banks, kept stable in world space. The
  // surface normals carry these highlights across the ball as it flows.
  float bounce = smoothstep(.53,1.06,-y);
  vec3 lower = mix(vec3(.005,.008,.012),vec3(.52,.58,.67),bounce);
  float shore = ray.y+.58+.14*sin(4.*az)+.048*detail*sin(17.*ray.x);
  lower += vec3(.47,.48,.50)*exp(-27.*shore*shore);
  vec3 field = mix(lower*groundTint,upper*skyTint,above);
  // Black reflected banks follow the displaced normals. Their uneven lips
  // taper into the silver belly, leaving the silhouette and glint intact.
  float shelf = .64 + .15*sin(az*3.-.8) + .065*sin(az*5.+1.6);
  float bank = smoothstep(-shelf-edge,-shelf+edge,y)*(1.-above);
  field = mix(field,vec3(.0015,.002,.004),.98*bank);
  vec3 toSun = ray-normalize(vec3(-.12,.55,1.));
  float d2 = dot(toSun,toSun);
  ink = bank*smoothstep(.005,.10,d2);
  float spread = .004 + .25*footprint*footprint;
  field += vec3(1.,.58,.23)*(.18*exp(-d2*22.)+(.024/spread)*exp(-d2/spread));
  return field;
}
`

// Same closed surface and concave contact in the color and shadow passes.
// hgSide is -1 on the wearer's right, +1 on the left. Impact is expressed
// in the sphere's rest frame and rides the corresponding arm animation.
const vertexHeader = /* glsl */`
attribute float hgSide;
uniform float hgSeconds;
uniform float hgRadius;
uniform vec4 hgRight;
uniform vec4 hgLeft;
vec4 hgHit() { return hgSide < 0. ? hgRight : hgLeft; }

// Two low-order surface-tension modes on different axes. They move volume
// between lobes instead of scaling the whole ball. Their spherical mean is
// zero. xyz = gradient of radial displacement, w = fractional radius change.
// The two periods and opposite phase offsets avoid a synchronized pulse.
vec4 hgSurface(vec3 n) {
  float t=hgSeconds + hgSide*.965;
  vec3 a=vec3(.8,0.,.6);
  vec3 b=vec3(-.36,.8,.48);
  float u=dot(n,a), v=dot(n,b);
  float c=cos(t*2.56), s=sin(t*2.56);
  float h=.052*((u*u-v*v)*c+2.*u*v*s);
  vec3 slope=.104*((u*c+v*s)*a+(u*s-v*c)*b);

  vec3 p=vec3(.6,0.,-.8);
  vec3 q=vec3(.48,.8,.36);
  float f=dot(n,p), g=dot(n,q);
  float k=f*f-g*g, l=2.*f*g;
  c=cos(t*4.41+.6);
  s=sin(t*4.41+.6);
  h+=.029*((k*f-l*g)*c+(k*g+l*f)*s);
  slope+=.087*((k*c+l*s)*p+(k*s-l*c)*q);
  // Keep the lower cap inside the four stops. Include the derivative of
  // the smooth envelope so the reflection stays continuous at that seam.
  float w=clamp((n.y+.69)/.60,0.,1.);
  float freeSurface=w*w*(3.-2.*w);
  slope*=freeSurface;
  slope.y+=h*10.*w*(1.-w);
  return vec4(slope,h*freeSurface);
}
`
const movingNormal = /* glsl */`
#include <beginnormal_vertex>
vec4 hgMotion = hgSurface(normal);
vec3 hgSlope = hgMotion.xyz - normal * dot(hgMotion.xyz, normal);
objectNormal = normalize(normal - hgSlope / (1. + hgMotion.w));
`
const displace = /* glsl */`
#include <begin_vertex>
transformed += normal*(hgRadius*hgMotion.w);
vec4 hgContact = hgHit();
if (hgContact.w >= 0. && hgContact.w < .60) {
  vec3 delta = normal-hgContact.xyz;
  float dent = smoothstep(0.,.10,hgContact.w)*(1.-smoothstep(.10,.60,hgContact.w));
  transformed -= normal*(.033*dent*exp(-dot(delta,delta)*10.));
}
`
const varyings = /* glsl */`
varying vec4 vHgPatch;
varying vec3 vHgU;
varying vec3 vHgV;
varying vec3 vHgMount;
varying vec3 vHgInward;
`
const patch = /* glsl */`
vec3 axisU = normalize(cross(vec3(0.,0.,1.),hgContact.xyz));
vec3 axisV = cross(hgContact.xyz,axisU);
vHgPatch = vec4(dot(normal,axisU),dot(normal,axisV),dot(normal,hgContact.xyz),hgContact.w);
mat3 hgFrame = normalMatrix;
#ifdef USE_SKINNING
  hgFrame = hgFrame * mat3(skinMatrix);
#endif
vHgU = normalize(hgFrame*axisU);
vHgV = normalize(hgFrame*axisV);
vHgMount = normalize(hgFrame*vec3(.08*hgSide,-1.,.12));
vHgInward = normalize(hgFrame*vec3(-hgSide,.06,-.18));
`

// Spherical tangent coordinates avoid the seam and duplicate ripples on the
// reverse hemisphere that a planar texture or absolute world UVs would give.
const waves = /* glsl */`
float hgCrest = 0.;
float hgCore = 0.;
// Only filter the small, crossing ripples. The moving curvature above
// survives down to tactical scale and runs in both colour and shadow.
float hgFine = 1.-smoothstep(.07,.28,length(fwidth(normal)));
float hgSeatAngle = dot(normal, vHgMount);
float hgAcross = dot(normal,vHgInward);
float hgFlow = .042*hgFine*sin(8.*hgSeatAngle+2.1*hgAcross-hgSeconds*2.25);
float hgCross = .025*hgFine*sin(6.5*hgAcross-3.2*hgSeatAngle+hgSeconds*2.98);
normal = normalize(normal + hgFlow*(vHgMount-hgSeatAngle*normal) +
                   hgCross*(vHgInward-hgAcross*normal));
if (vHgPatch.w >= 0. && vHgPatch.w < 1.) {
  float age = vHgPatch.w;
  vec2 p = vHgPatch.xy;
  vec2 a = abs(p);
  float k = smoothstep(-.09,.09,a.x-a.y);
  float d = max(a.x,a.y)+.068*min(a.x,a.y);
  vec2 slope = sign(p)*mix(vec2(.068,1.),vec2(1.,.068),k);
  float fade = smoothstep(.08,.50,vHgPatch.z)*(1.-smoothstep(.46,1.,age));
  vec3 offset = vec3(d-.09-1.02*age)+vec3(0.,.235,.47);
  float width = max(.028,.6*fwidth(d));
  vec3 bands = exp(-(offset*offset)/(width*width))*vec3(1.,.68,.42);
  hgCrest = dot(bands,vec3(1.))*fade*min(1.,.095/width);
  float bend = dot(bands,offset/width)*.40*fade;
  hgCore = exp(-dot(p,p)*12.)*(1.-smoothstep(.09,.6,age))*fade;
  vec2 disturbance = bend*slope - 1.9*hgCore*p;
  vec3 delta = disturbance.x*vHgU + disturbance.y*vHgV;
  normal = normalize(normal + delta - normal*dot(normal,delta));
}
`

const reflections = /* glsl */`
float hgInk = 0.;
#if defined(RE_IndirectSpecular)
  vec3 hgRay = reflect(-geometryViewDir, geometryNormal);
  vec3 hgWorld = inverseTransformDirection(hgRay, viewMatrix);
  vec3 hgSky = vec3(1.), hgGround = vec3(1.);
  #if NUM_HEMI_LIGHTS > 0
    hgSky = mix(vec3(.54),hemisphereLights[0].skyColor,.39);
    hgGround = mix(vec3(.47),hemisphereLights[0].groundColor,.48);
  #endif
  vec3 distant = mercurySky(hgWorld,hgSky,hgGround,hgInk);
  // Solid armour facing the inner hemisphere blocks a small portion of sky.
  // This analytic approximation is independent of neighbouring units.
  float facing = dot(hgRay,vHgInward);
  vec3 shell = mix(vec3(.009,.011,.017),vec3(.18,.16,.14),smoothstep(.85,.99,facing));
  distant = mix(distant,shell,.86*smoothstep(.79,.92,facing));
  // Narrow, arm-relative reflected saddle and paint below the silver ball.
  float seat = dot(hgRay, vHgMount);
  vec3 underside = mix(vec3(.037,.045,.063),hgPaint,smoothstep(.86,.94,seat));
  distant = mix(distant,underside,.84*smoothstep(.76,.92,seat));
  radiance = .006*radiance + distant;
#endif
`

export function mercurySurface(environment, paint, hits, seconds, radius) {
  const metal = new T.MeshStandardMaterial({
    name:'Mercury • optical surface', color:0xf7f9ff, metalness:1, roughness:.058,
    envMap:environment, envMapIntensity:.90,
  })
  const depth = new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
  for (const mat of [metal,depth]) {
    mat.customProgramCacheKey=()=>mat===metal?'mercury-01j-v4':'mercury-depth-01j-v4'
    mat.onBeforeCompile=shader=>{
      shader.uniforms.hgRight=hits.right
      shader.uniforms.hgLeft=hits.left
      shader.uniforms.hgSeconds=seconds
      shader.uniforms.hgRadius={value:radius}
      // MeshDepthMaterial only evaluates the normal chunk for displacement
      // maps, so define the radial profile at the position chunk in that pass.
      shader.vertexShader=vertexHeader+shader.vertexShader
        .replace('#include <beginnormal_vertex>',mat===depth ? '#include <beginnormal_vertex>' : movingNormal)
        .replace('#include <begin_vertex>',mat===depth
          ? 'vec4 hgMotion = hgSurface(normal);\n'+displace
          : displace+patch)
      if(mat===depth) return
      shader.uniforms.hgPaint={value:paint}
      shader.vertexShader=varyings+shader.vertexShader
      shader.fragmentShader=varyings+'uniform vec3 hgPaint;\nuniform float hgSeconds;\n'+sky+shader.fragmentShader
        .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+waves)
        .replace('#include <lights_fragment_maps>','#include <lights_fragment_maps>\n'+reflections)
        .replace('#include <opaque_fragment>',`
          // Retain the dark reflection in a bright field without dulling
          // direct highlights or the absorption flash.
          outgoingLight *= 1.0-.76*hgInk*(1.-smoothstep(.18,.90,max(outgoingLight.r,outgoingLight.b)));
          outgoingLight *= 1.0-.86*hgCore;
          outgoingLight += vec3(1.4,2.25,3.)*hgCrest + vec3(2.,.86,.2)*hgCore*hgCore;
          #include <opaque_fragment>`)
    }
  }
  return {metal,depth}
}
