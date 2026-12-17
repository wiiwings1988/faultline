// Volumes evaluated in local coordinates keep the rolling fronts coherent under
// a camera orbit. The same tileable vector noise drives fire and exhaust.
import * as T from 'three'
export const EFFECT_SPAN=10
const clamp=T.MathUtils.clamp
let field

function noiseVolume(){
  if(field) return field
  const n=64, cells=n**3
  const bytes=new Uint8Array(cells*4), lattice=new Float32Array(cells)
  let h=763193
  const random=()=>((h=Math.imul(h,1664525)+1013904223|0)>>>0)/4294967296
  const mix=(a,b,w)=>a+(b-a)*w
  for(let c=0;c<4;++c){
    const acc=new Float32Array(cells)
    let amp=1, weight=0
    for(let m=c===3?8:4; m<=n; m*=2){
      for(let i=0;i<m**3;++i)lattice[i]=random()-.5
      const stride=n/m, wrap=m-1
      const ease=v=>v*v*(3-2*v)
      for(let z=0;z<n;++z){
        const z0=Math.floor(z/stride), z1=(z0+1)&wrap, fz=ease(z/stride-z0)
        for(let y=0;y<n;++y){
          const y0=Math.floor(y/stride), y1=(y0+1)&wrap, fy=ease(y/stride-y0)
          const b0=m*(y0+m*z0), b1=m*(y1+m*z0), b2=m*(y0+m*z1), b3=m*(y1+m*z1)
          for(let x=0;x<n;++x){
            const x0=Math.floor(x/stride),x1=(x0+1)&wrap,fx=ease(x/stride-x0)
            const f0=mix(lattice[b0+x0],lattice[b0+x1],fx),f1=mix(lattice[b1+x0],lattice[b1+x1],fx)
            const f2=mix(lattice[b2+x0],lattice[b2+x1],fx),f3=mix(lattice[b3+x0],lattice[b3+x1],fx)
            acc[x+n*(y+n*z)]+=amp*mix(mix(f0,f1,fy),mix(f2,f3,fy),fz)
          }
        }
      }
      amp*=c===3?.62:.52
      weight+=amp
    }
    for(let i=0;i<cells;++i)bytes[(i<<2)+c]=clamp(127.5+acc[i]*212/(weight+.35),0,255)
  }
  field=new T.Data3DTexture(bytes,n,n,n)
  field.wrapS=field.wrapT=field.wrapR=T.RepeatWrapping
  field.minFilter=field.magFilter=T.LinearFilter
  field.needsUpdate=true
  return field
}
const volumeFS=`
uniform highp sampler3D noiseMap;
uniform float clock, seed, power, head, tail, curveSide;
uniform vec3 tint;
uniform vec4 height;
varying vec3 entry;
varying vec3 ray;
vec4 wind(vec3 p){return textureLod(noiseMap,p,0.)-.5;}
float dither(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){
  vec3 dir=normalize(ray);
  vec3 boxPos=entry+vec3(.5,.5,0.);
  vec3 t=(step(vec3(0.),dir)-boxPos)/(dir+vec3(.0000001));
  float exitDist=min(t.x,min(t.y,t.z));
  float alpha=0.;
  float heat=0.;
#ifdef VAPOR
  const int N=20;
  float tt=clock*.97;
#else
  const int N=27;
  float tt=clock*1.98;
#endif
  // Restrict the integral to a cone in the flame volume. The curved exhaust
  // follows the chest plate out to the side and turns into the space aft.
#ifdef VAPOR
  float start=0., stop=exitDist;
#else
  vec4 e=vec4(entry.xy,-entry.xy);
  vec4 v=vec4(dir.xy,-dir.xy);
  vec4 plane=(vec4(.095+.87*entry.z)-e)/(v-.87*dir.z+vec4(.0000001));
  vec4 above=step(vec4(.87*dir.z),v);
  vec4 front=mix(plane,vec4(0.),above);
  float start=max(0.,max(max(front.x,front.y),max(front.z,front.w)));
  vec4 back=mix(vec4(2.),plane,above);
  float stop=min(exitDist,min(min(back.x,back.y),min(back.z,back.w)));
#endif
  if(stop<=start)discard;
  float stepSize=(stop-start)/float(N);
  float ds=length(dir*vec3(1.,1.,1.92))*stepSize;
  vec3 p=entry+dir*(start+stepSize*(.46+.08*dither(gl_FragCoord.xy)));
  for(int i=0;i<N;i++,p+=dir*stepSize){
    float z=p.z;
    if(z<tail-.04||z>head+.02)continue;
    float h=dot(height,vec4(p,1.));
    if(h<0.)continue;
    vec2 q=p.xy;
#ifdef VAPOR
    // Analytic bend. The first short part follows the louvres, the next
    // clears the pauldron, the remaining two thirds trail behind the back.
    q.x+=curveSide*.321*(1.-exp(-7.55*z));
    q.y-=.077*z*z;
    float r=.016+.105*z+.018*smoothstep(.018,.19,z);
    if(length(q)>r*2.7)continue;
    vec3 f=vec3(q*3.4,z*1.16-tt)+vec3(seed,.27*clock,seed);
    vec4 a=wind(f),b=wind(f*2.8+a.yxz*.36+vec3(0.,tt*.13,tt*.86));
    float w=length(q/r+a.xy*(.48+1.9*z)+b.zx*.49);
    float fall=1.-smoothstep(.36,1.,z);
    float turb=.7*a.z+.45*b.y;
    float rho=(1.-smoothstep(.1,1.48,w-turb))*(.52+1.45*abs(turb));
    rho*=.63+.37*smoothstep(-.45,.2,cos(24.*z-clock*12.+seed+turb*6.));
    rho*=smoothstep(tail-.025,tail+.015,z)*(1.-smoothstep(head-.17,head+.023,z));
    rho*=1.-smoothstep(.44,.5,abs(p.x));
    alpha+=rho*fall*ds*19.5;
    heat+=rho*fall*ds*(1.-z)*9.;
#else
    // Two scales of rolling noise transport the luminous core and the
    // filaments at different rates. Keep the front visible until the last lick.
    float spread=1.-exp(-3.5*z);
    float pulse=sin(31.*z-clock*11.+seed)*.074+.915;
    float r=(.040+.212*spread)*pulse;
    q.y-=.141*z*z-.056*sin(z*10.-clock*5.)*z;
    float tongue=smoothstep(.18,.9,z);
    q.y-=tongue*.072*sin(z*27.-clock*10.+seed+q.x*14.);
    q.x+=.044*sin(z*19.-clock*6.+seed)*z;
    if(length(q)>r*2.38)continue;
    float trail=(1.-smoothstep(head-.105,head+.01,z))*smoothstep(tail-.023,tail+.034,z);
    trail*=1.-smoothstep(.402,.5,max(abs(p.x),abs(p.y)));
    vec3 f=vec3(q*(2.4-.93*z),z*1.97-tt*.79)+vec3(seed,clock*.16,seed);
    vec4 a=wind(f);
    vec4 b=wind(f*2.53+.43*a.gbr+vec3(clock*.13,0.,tt*.78));
    vec4 c=wind(f*5.97+.44*b.gbr+vec3(.24,tt*.26,tt*1.75));
    vec2 warp=a.rg*1.07+b.gb*.59+c.gr*.22;
    float curl=a.b*.91+b.a*.65+c.a*.37;
    float rim=smoothstep(.0,.155,z);
    float rad=length(q/r+warp*(.19+.93*rim+.88*z));
    float d=1.-rad+curl*(.52+1.22*rim);
    d-=smoothstep(.69,1.08,z)*(1.31-1.75*a.g);
    float activity=trail*(1.-smoothstep(.89,1.025,z)*.95);
    float skin=1.-smoothstep(.008,.147,abs(d-.165));
    float rho=smoothstep(-.28,.37,d)*(.44+.56*smoothstep(0.,.63,d));
    float edge=smoothstep(-.94,.21,d);
    alpha+=ds*(edge*.52+rho*18.+skin*5.4)*activity;
    float lum=max(0.,d+.10);
    heat+=ds*(lum*lum*6.8+skin*3.22+edge*.13)*activity*(1.12-.824*z);
    float jet=1.-smoothstep(.15,.94,rad);
    heat+=ds*(jet*(1.-smoothstep(.0,.34,z))*24.+skin*.65);
    heat+=ds*max(0.,.155-z)*100.*smoothstep(.39,.86,d);
#endif
  }
  if(alpha<.002)discard;
#ifdef VAPOR
  vec3 col=mix(tint,vec3(.66,.71,.75),.23+.35*clamp(heat,0.,1.));
  float opacity=(1.-exp(-alpha))*power*.95;
#else
  float core=smoothstep(.65,1.92,heat);
  vec3 col=tint*(.47+smoothstep(.0,.31,heat)*.68)+.005;
  col=mix(col,sqrt(tint)*.95+.08,smoothstep(.29,1.08,heat));
  col=mix(col,vec3(1.,.998,1.),core);
  float opacity=(1.-exp(-alpha))*power;
#endif
  gl_FragColor=vec4(col,opacity);
  #include <colorspace_fragment>
}`

export {volumeFS,noiseVolume}
