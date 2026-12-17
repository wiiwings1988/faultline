import * as T from 'three'
import {windShader} from './wind-shader.mjs'
import {oceanWaveShader} from '../water-surface.mjs'

export const rainCount=9200

// A shared sampling volume for airborne particles and their ground contacts.
export function flightUniforms(wind,width,height){
 return {...wind,extent:{value:new T.Vector2(width,height)},fieldOffset:{value:new T.Vector2()},
  reliefSize:{value:new T.Vector2()},surfaceMask:{value:null},seaLevel:{value:0},coastalSurface:{value:0},
  intensity:{value:.72},viewport:{value:new T.Vector2(1920,1080)},bearing:{value:0}}
}

export function particleSeeds(count,snow=false){
 const data=new Float32Array(4*count)
 let state=snow?19497:23794
 for(let i=0;i<data.length;i++){
  state=Math.imul(state,1664525)+1013904223|0
  data[i]=(state>>>0)/4294967296
 }
 return data
}

// Rain ribbons and wet rings share the same rain seed sequence. No per-frame
// geometry or noise is generated, even if the simulation is paused.
export function rainQuads(count){
 const geo=new T.InstancedBufferGeometry()
 geo.setIndex([0,1,2,0,2,3])
 geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
 geo.setAttribute('aSeed',new T.InstancedBufferAttribute(particleSeeds(count),4))
 geo.instanceCount=count
 return geo
}

export const flightShader=`${windShader}
${oceanWaveShader}
uniform vec2 extent,fieldOffset,reliefSize,viewport;
uniform float intensity,seaLevel,coastalSurface,bearing;
uniform sampler2D surfaceMask;
attribute vec4 aSeed;
const float impactPhase=.78;
float phaseQ,born,fallTime,peak,travelStart;
vec2 launch,along,across,pulseOrigin,eddy;
vec4 variety;

// Surface height and open water flag from the same land/water boundary.
vec2 landingInfo(vec2 p,float t){
 if(coastalSurface<.5)return vec2(0.);
 vec2 uv=coastalSurface>1.5?(p+8.)/(reliefSize+16.):clamp(p/extent,vec2(0.),vec2(1.));
 vec4 shore=texture2D(surfaceMask,uv);
 if(shore.r<.5)return vec2(seaLevel+oceanWaveHeight(p,envWind,t),1.);
 return vec2(coastalSurface>1.5?shore.b*320.-64.:0.,0.);
}
float landingSurface(vec2 p,float t){return landingInfo(p,t).x;}
float dropWeight(){return .52*(1.-aSeed.z)+.48*variety.y;}

// The sine differences integrate a rotating crosswind from birth. Nearby
// paths share a slow gust but each particle responds at a different rate.
vec2 freeTravel(float age){
 float travel=envTravelAt(born+age)-travelStart;
 float force=envWind.z;
 float p=6.2831853*variety.y;
 #ifdef FLAKE
  float flutter=1.2+1.85*variety.w;
  float swing=p+age*flutter;
  float strength=(.24+min(1.8,force))*(3.8+9.*variety.z);
  float down=travel*(.67+.79*variety.x)
   +strength*(sin(swing)-sin(p));
  float side=travel*(variety.w-.5)*.27
   +strength*(cos(swing)-cos(p))
   +(3.+13.*force)*(sin(eddy.x+age*1.22)-sin(eddy.x));
 #else
  // Blend the wind-to-fall ratio toward a common inclination. Both fast
  // and slow drops keep their original speed, size and exposure ranges.
  float fallSpeed=peak/fallTime;
  float response=mix(1.88+1.47*aSeed.z+.62*variety.x,2.93*fallSpeed/465.,.24);
  float down=travel*response*(1.+.15*sin(eddy.y));
  float side=travel*(.86*(variety.z-.5)+.55*sin(eddy.x))
   +force*5.1*(sin(eddy.y+age*4.1)-sin(eddy.y));
 #endif
 return along*down+across*side;
}

void startFlight(){
 #ifdef FLAKE
  float life=5.05+aSeed.z*5.3;
  fallTime=life;
 #else
  float life=.65+aSeed.z*.53;
  fallTime=impactPhase*life;
 #endif
 float cycle=floor(envTime/life+aSeed.w);
 phaseQ=fract(envTime/life+aSeed.w);
 #ifdef RAIN_CONTACT
  // Most drops are airborne. Avoid the full trajectory for those instances.
  if(phaseQ<impactPhase)return;
 #endif
 born=(cycle-aSeed.w)*life;
 travelStart=envTravelAt(born);
 // Match WindField.sample at birth. A later turn of the prevailing wind
 // must not rotate an older trajectory about its starting point.
 float angle=bearing+radians((5.*sin(.11*born)+2.*sin(.027*born))*envWind.z);
 along=vec2(cos(angle),sin(angle));across=vec2(-along.y,along.x);
 vec2 span=extent+vec2(500.);
 launch=fract(aSeed.xy+cycle*vec2(.754877666,.569840296))*span-vec2(250.);
 variety=fract(aSeed.wxyz*vec4(19.13,31.71,47.17,67.57)+aSeed.zwxy*11.51
   +cycle*vec4(.513,.731,.317,.657));
 eddy=vec2(dot(launch,vec2(.012,.018))-.93*born,dot(launch,vec2(-.023,.009))+.72*born);
 #ifdef FLAKE
  peak=264.+205.*variety.y;
 #else
  peak=267.+119.*variety.w;
 #endif
 // One translation for the whole streak. Freeze the sampling position on
 // impact so the subsequent ripple does not keep going with the wind.
 vec2 head=launch+freeTravel(clamp(envTime-born,0.,fallTime));
 launch+=mod(head+vec2(250.)-fieldOffset,span)+fieldOffset-vec2(250.)-head;
 pulseOrigin=launch+freeTravel(.5*fallTime);
}

vec3 flightAt(float age){
 float q=age/fallTime;
 vec2 p=launch+freeTravel(age);
 float h=peak*(1.-q);
 #ifdef FLAKE
  h+=(2.+3.6*envWind.z)*sin(3.14159265*q)*sin(age*(1.8+variety.x)+eddy.y+6.28*variety.y);
  vec3 air=envParticle(born+age,pulseOrigin,peak*.4,born,vec3(1.15,1.6,.14));
 #else
  vec3 air=envParticle(born+age,pulseOrigin,peak*.4,born,vec3(.42,7.5,.015));
 #endif
 return vec3(p.x,h,p.y)+air;
}
`
