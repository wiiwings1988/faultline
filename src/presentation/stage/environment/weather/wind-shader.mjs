import {Vector3,Vector4} from 'three'
export function createWindUniforms(){return {envTime:{value:0},envWind:{value:new Vector3(1,0,.75)},envTravel:{value:0},envCount:{value:0},envEvents:{value:Array.from({length:4},()=>new Vector4())},envShapes:{value:Array.from({length:4},()=>new Vector4())}}}
export function updateWindUniforms(uniforms,wind,time){
 const global=wind.sample(time),events=wind.renderEvents(time)
 uniforms.envTime.value=time;uniforms.envWind.value.set(global.x,global.z,global.strength);uniforms.envTravel.value=global.travel;uniforms.envCount.value=events.length
 events.forEach((e,i)=>{uniforms.envEvents.value[i].set(e.x,e.z,e.start,e.radius);uniforms.envShapes.value[i].set(e.strength,e.life,e.speed,e.width)})
}
// Identical pulse/drag equations to WindField. This is shared by precipitation,
// volume transport, and the colour/depth passes of rooted vegetation.
export const windShader=`
uniform float envTime,envTravel;uniform vec3 envWind;uniform int envCount;uniform vec4 envEvents[4],envShapes[4];
vec4 envPulse(vec4 e,vec4 s,vec2 p,float height){
 vec2 delta=p-e.xy;float dist=length(delta);if(dist>=e.w)return vec4(0.);
 float spatial=(1.-smoothstep(.04*e.w,e.w,dist))/(1.+pow(dist/(e.w*.65),2.));float shear=.12*sin(delta.x*.071+delta.y*.053);
 return vec4(vec2(delta.x-delta.y*shear,delta.y+delta.x*shear)/max(8.,dist),s.x*spatial*exp(-max(0.,height)/140.),dist/max(1.,s.z));
}
float envDuration(vec4 s,float arrival){return min(clamp(2.*s.w/max(1.,s.z),.14,.45),max(0.,s.y-arrival));}
vec3 envParticle(float time,vec2 p,float height,float born,vec3 material){
 vec3 total=vec3(0.);float k=material.y;
 for(int i=0;i<4;i++){
  if(i>=envCount)break;
  vec4 e=envEvents[i],s=envShapes[i],pulse=envPulse(e,s,p,height);float duration=envDuration(s,pulse.w),now=time-e.z-pulse.w,lo=max(0.,born-e.z-pulse.w),hi=min(now,duration);
  if(pulse.z<=0.||duration<=0.||hi<=lo)continue;
  float w=3.141592654/duration,scale=70.*pulse.z*material.x;
  float v=scale*k/(k*k+w*w)*(exp(-k*(now-hi))*(k*sin(w*hi)-w*cos(w*hi))-exp(-k*(now-lo))*(k*sin(w*lo)-w*cos(w*lo)));
  float distance=max(0.,scale*(cos(w*lo)-cos(w*hi))/w-max(0.,v)/k);
  total+=vec3(pulse.x,material.z,pulse.y)*distance;
 }
 return total;
}
vec2 envSpring(vec2 p,float soft){
 vec2 total=vec2(0.);float frequency=mix(8.,5.5,soft),damping=mix(2.3,1.7,soft);
 for(int i=0;i<4;i++){
  if(i>=envCount)break;vec4 e=envEvents[i],s=envShapes[i],pulse=envPulse(e,s,p,0.);float now=envTime-e.z-pulse.w;
  if(pulse.z<=0.||now<=0.||envDuration(s,pulse.w)<=0.)continue;
  total+=pulse.xy*pulse.z*mix(.20,.26,soft)*exp(-damping*now)*sin(frequency*now);
 }
 return total;
}
float envBase(vec2 p){float q=dot(p,envWind.xy);return max(.05,.78+.22*sin(.9*envTime-q*.006)+.13*sin(2.1*envTime+.8-q*.02))*envWind.z;}
float envTravelAt(float t){return envWind.z*(.78*t+(.22/.9)*(1.-cos(.9*t))+(.13/2.1)*(cos(.8)-cos(2.1*t+.8)))*70.;}
`
