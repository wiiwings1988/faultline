// Both effects run in the animated socket's coordinates. The factory owns one
// repeating field: RGB for the turbulent flow, A for elongated paint marks.
import {RED_HEAT_PERCENT} from '../../firebat-heat.ts'

const volumeVS=`
varying vec3 entry;
varying vec3 ray;
void main() {
  vec4 p = modelViewMatrix*vec4(position,1.);
  vec3 direction = isOrthographic ? vec3(0.,0.,-1.) : p.xyz;
  ray = inverse(mat3(modelViewMatrix))*direction;
  entry = position+vec3(0.,0.,.5);
  gl_Position = projectionMatrix*p;
}
`
const volumeFS=`
uniform highp sampler3D noiseMap;
uniform float clock, seed, power, head, tail, curveSide;
uniform vec3 tint;
uniform vec4 height;
uniform vec4 reachCoord, lateralCoord;
uniform float heatLevel, originRatio, arcRatio, inward;
#ifdef VAPOR
uniform vec4 ventDrift;
#endif
uniform mat4 projectionMatrix, modelViewMatrix;
varying vec3 entry;
varying vec3 ray;
vec4 wind(vec3 p){return textureLod(noiseMap,p,0.)-.5;}
float dither(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
#ifndef VAPOR
// Forward travel and the rate of lateral folding are independent.
// All coordinates here are local to this arm.
float travel(float z){return z*(.34+.73*z);}
// Each knot describes a short change in direction and volume at emission.
// Blend four neighbours with a cubic B-spline so even acceleration is
// continuous. Rewinding or pausing needs no mutable particle state.
vec3 knot(float index){
  vec3 a=fract((mod(index,251.)+seed*11.3)*vec3(.1031,.11369,.13787));
  a+=dot(a,a.yzx+19.19);
  return 2.*fract((a.xxy+a.yzz)*a.zyx)-1.;
}
vec3 packet(float time){
  float i=floor(time), t=fract(time), s=1.-t;
  float a=s*s*s, d=t*t*t;
  return (a*knot(i-1.)+(4.-6.*t*t+3.*t*t*t)*knot(i)
        +(4.-6.*s*s+3.*s*s*s)*knot(i+1.)+d*knot(i+2.))/6.;
}

// Faster near the socket, converging to the existing motion at the outer folds.
float tonguePhase(float z){return z*(.50+.60*z)-.88*clock;}
// t is the local time within one randomly shaped, finite-lived crest.
// Both ends taper to zero before the particle index can change.
float tongue(vec2 v,float advect,float rate,float lane,float phase,float spread){
  float at=advect*rate+phase;
  float id=floor(at+.5);
  vec3 dice=knot(id+phase*16.);
  float t=(at-id-.043*dice.z)/(.426+.021*dice.x);
  float off=lane*(.83+.22*dice.x)+.39*dice.y;
  vec2 c=vec2(.49*dice.x,off)*(.77-.50*t);
  c+=vec2(.18*dice.y,.31*dice.z)*(1.-2.35*t*t);
  vec2 d=(v-c)/vec2(.81,.70);
  d.y+=.12*t;
  float radius=spread*(1.+.15*dice.z-.16*t);
  float density=radius*(1.-t*t)-length(d)*.86;
  return mix(max(-.61,density),-.61,smoothstep(.80,1.,abs(t)));
}

// Inverse rotation inside a moving pocket on a shear layer. The radius is
// smaller than the cell's half width, so the wrap is outside its support.
vec2 roll(float age,float y,float size,float spin){
  vec2 d=vec2((fract(age*2.5+.5)-.5)*.68,y);
  float w=max(0.,1.-dot(d,d)/(size*size));
  float t=spin*w*w;
  vec2 shift=2.*t/(1.+t*t)*(vec2(-d.y,d.x)-t*d);
  return vec2(shift.x/1.7,shift.y);
}
vec4 flameSpace(vec3 p){
  float z=p.z;
  float loose=smoothstep(.13,.38,z);
  float age=travel(z)-.83*clock;
  // The jet holds its heading. On the outside, older material drags
  // behind the fast centre and turns over gradually as it rises.
  float slip=min(.13,dot(p.xy,p.xy)*.72);
  // Crossfade neighbouring time scales, never multiply the clock by
  // distance. The latter would wind up into finer ripples as time passes.
  vec3 pulse=vec3(0.);
  if(z>.19)pulse=packet((age+slip)*5.8+seed*8.);
  if(z<.46){
    vec3 swell=packet((age+slip)*2.67+seed*4.1);
    pulse=mix(swell,pulse,smoothstep(.19,.46,z));
  }
  if(z>.43){
    float flutter=travel(z)-1.14*clock+slip*.74+.12*p.x-.105*p.y;
    vec3 whip=packet(flutter*8.45+seed*13.2);
    pulse=mix(pulse,.28*pulse+.84*whip,smoothstep(.43,.78,z));
  }
  vec2 q=p.xy-loose*vec2(.104,.197)*pulse.xy;
  q.y-=.165*z*z;
  float rim=.044+.235*z;
  float size=.081+.153*z;
  float drift=age+seed*.29+q.x*.12+slip*.53+.08*pulse.b;
  vec2 curl=roll(drift,q.y-rim,size,-1.12)+roll(drift+.18,q.y+rim,size,.84);
  q.y+=curl.y*loose;
  return vec4(q,z+loose*(curl.x+slip+.055*z*pulse.r),pulse.z);
}
// Short tongues flare away from the rim before the narrow jet opens.
// Angular noise keeps the crown attached to the socket from every view.
vec3 crown(vec3 p,float ignition,float streak){
  float z=p.z;
  float r=length(p.xy);
  vec2 around=p.xy/max(.001,r);
  vec3 tongues=wind(vec3(around*.38+seed,2.5*z-1.07*clock+seed)).rgb;
  float size=1.-.34*heatLevel+.23*ignition;
  float life=clamp(.081+.27*tongues.x+.032*ignition+.15*streak,.033,.19);
  float burning=1.-smoothstep(life-.035,life+.015,z);
  float lip=mix(.033,.025,heatLevel);
  float arc=lip+size*(.116+.165*tongues.y+.067*streak)*(1.-exp(-17.*z));
  float width=size*(.012+.016*burning+.015*tongues.z);
  float dist=abs(r-arc)/width;
  float mask=burning*(1.-smoothstep(.09,1.22,dist));
  mask*=mix(1.,smoothstep(-.24,.13,streak+.8*tongues.b),smoothstep(.012,.078,z));
  float glow=(1.-smoothstep(0.,.104,z))*(1.-smoothstep(.016,.116*size,r));
  float hot=.48+.29*ignition-.25*dist-2.16*z+.16*tongues.b+.42*streak;
  return vec3(mask,hot,glow);
}
// Long and short dabs shed from the front. Inverse-map a slowing outward
// drift with increasing lift. They keep travelling after a crest folds.
vec2 fragments(vec3 p){
  float t=max(0.,p.z-.53);
  vec2 away=p.xy-vec2(0.,.065+1.24*t*t);
  vec2 lane=away/(.72+1.22*t);
  float flight=p.z+1.78*t*t-.59*clock;
  vec3 gust=wind(vec3(lane*.88+seed,flight*.97+clock*.043)).rgb;
  vec3 path=vec3(lane*1.56,flight*1.64)+vec3(seed*1.97,seed,seed*.17);
  path+=vec3(gust.xy*(.16+.24*t),gust.b*.17);
  vec4 cell=textureLod(noiseMap,path,0.);
  float mark=smoothstep(.735,.991,cell.a+.44*(cell.g-.5)+.28*gust.b);
  float width=length(away*vec2(1.,.79));
  float strength=mark*smoothstep(.5,.70,p.z)*(1.-smoothstep(.27,.51,width));
  return strength*vec2(1.,.70+.73*gust.r+.48*(cell.b-.5)-.25*t);
}
// The Q heat gauge drives the inner colours. Keep the team pigment on
// the silhouette and detached tips, even when the centre is white hot.
vec3 paint(float pigment,float hot,float mantle,float basic,float charge){
  float red=smoothstep(.0,.8,tint.r-tint.b);
  vec3 shade=mix(vec3(.004,.007,.33),vec3(.57,.001,.043),red);
  vec3 light=mix(vec3(.008,.84,1.),vec3(1.,.34,.001),red);
  vec3 edge=mix(shade,tint,smoothstep(.09,.46,pigment));
  edge=mix(edge,light,smoothstep(.46,.79,pigment));
  vec3 gold=mix(vec3(1.,.132,.008),vec3(1.,.91,.025),smoothstep(.18,.50,hot));
  vec3 molten=mix(vec3(1.,.018,.003),vec3(1.,.245,.008),smoothstep(.11,.48,hot));
  molten=mix(molten,vec3(1.,.87,.15),smoothstep(.49,.73,hot));
  float white=(.06+.28*(1.-basic)+.66*mix(heatLevel,charge,.55))*smoothstep(.58,1.07-.26*charge,hot);
  vec3 core=mix(mix(gold,molten,charge),vec3(1.,.993,.9),white);
  return mix(edge,core,max(smoothstep(.034,.192,hot),mantle*charge));
}
#endif
void main(){
  vec3 dir=normalize(ray);
  vec3 boxPos=entry+vec3(.5,.5,0.);
  vec3 t=mix(boxPos,1.-boxPos,step(vec3(0.),dir))/max(abs(dir),vec3(.0000001));
  float exitDist=min(t.x,min(t.y,t.z));
  float alpha=0.;
  float heat=0.;
  float firstSurface=-1.;
#ifdef VAPOR
  const int N=20;
  float visibleHead=head;
  float tt=clock*.97;
#else
  const int N=28;
  // Only the basic stream has a circular end cap (see Stream.update).
  float basic=step(.0001,arcRatio);
  // Ease through gold, then bloom to red at the HUD threshold. Core
  // brightness and the reach of the red mantle still grow up to full heat.
  const float redHeat=${(RED_HEAT_PERCENT/100).toFixed(2)};
  float charge=.36*smoothstep(.02,redHeat,heatLevel)
              +.64*smoothstep(redHeat-.14,redHeat,heatLevel);
  float bandEnd=.40+.27*mix(heatLevel,charge,.66);
  float tt=clock*1.0375;
  float visibleHead=head;
  float ignition=1.-smoothstep(.65,1.10,visibleHead);
  float pigment=0., flecks=0., glow=0., mantle=0.;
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
  // Fine bristles are sampled only once at the point nearest the stream axis.
  // This keeps the streaks coherent in object space without marching at the
  // frequency of the narrowest mark.
  vec3 mid=entry+dir*clamp(-dot(entry.xy,dir.xy)/max(.001,dot(dir.xy,dir.xy)),0.,exitDist);
  vec4 bend=flameSpace(mid);
  vec3 strand=vec3(bend.xy*2.62,travel(bend.z)*1.25-tt)+vec3(seed);
  vec3 sweep=wind(strand*vec3(.51,.51,.81)).rgb;
  vec3 bristle=wind(strand*vec3(2.87,2.87,1.27)+vec3(sweep.xy*.38,0.)).rgb;
  float grain=bristle.b+.66*wind(strand*vec3(10.2,10.2,1.77)+sweep*.45).g;
  float grainWeight=smoothstep(.06,.31,mid.z);
  // Small cuts travel with the same material as the larger lobes.
  float a0=tonguePhase(mid.z);
  vec3 arch=wind(vec3(bend.xy*2.75,a0*1.60)+seed*1.43).rgb;
  vec3 cut=wind(vec3(bend.xy*5.6,a0*2.43)+.33*arch+seed).rgb;
  vec3 thread=wind(vec3(bend.xy*13.5,a0*3.12)+.42*cut+seed).rgb;

  float bite=smoothstep(.035,.265,arch.y*.59+cut.g+.58*thread.r);
  // A faster pass down the centre pulls hot streaks through the folds.
  vec3 rush=wind(vec3(bend.xy*6.1,mid.z*.91-1.53*clock)+seed).rgb;
#endif
  if(stop<=start)discard;
  float stepSize=(stop-start)/float(N);
  float ds=length(dir*vec3(1.,1.,1.92))*stepSize;
  float offset=.5;
#ifdef VAPOR
  // Measure optical depth in the original vent basis, before box padding.
  ds=length(vec3(dir.xy*ventDrift.w+ventDrift.xy*dir.z,1.92*(1.+ventDrift.z)*dir.z))*stepSize;
  offset=.46+.08*dither(gl_FragCoord.xy);
#endif
  vec3 p=entry+dir*(start+stepSize*offset);
  for(int i=0;i<N;i++,p+=dir*stepSize){
    float z=p.z;
#ifdef VAPOR
    // Keep the outlet tangent, then take up the wind over the shoulder.
    // This is the same chord offset used for the free puffs in bendSmoke.
    float windLag=p.z*(1.-p.z)*(1.-p.z);
    z=p.z+ventDrift.z*windLag;
#endif
    if(z<tail-.04||z>visibleHead+.02)continue;
    float h=dot(height,vec4(p,1.));
    if(h<0.)continue;
    vec2 q=p.xy;
#ifdef VAPOR
    q=q*ventDrift.w+ventDrift.xy*windLag;
    float edgeDistance=abs(q.x);
    // Analytic bend. The first short part follows the louvres, the next
    // clears the pauldron, the remaining two thirds trail behind the back.
    q.x+=curveSide*.321*(1.-exp(-7.55*z));
    q.y-=.13*z*z;
    float r=.019+.115*z+.024*smoothstep(.018,.19,z);
    // Keep the lip visible, tighten the jet over the chest, then widen
    // smoothly to meet the drifting puffs behind the shoulder.
    r=max(.019,r*mix(.62,1.,smoothstep(.28,.56,z)));
    if(length(q)>r*2.7)continue;
    vec3 f=vec3(q*3.4,z*1.16-tt)+vec3(seed,.27*clock,seed);
    vec4 a=wind(f),b=wind(f*2.8+a.yxz*.36+vec3(0.,tt*.13,tt*.86));
    float w=length(q/r+a.xy*(.48+1.9*z)+b.zx*.49);
    float fall=1.-smoothstep(.36,1.,z);
    float turb=.7*a.z+.45*b.y;
    float rho=(1.-smoothstep(.1,1.48,w-turb))*(.52+1.45*abs(turb));
    rho*=.63+.37*smoothstep(-.45,.2,cos(24.*z-clock*12.+seed+turb*6.));
    // A continuous column under the rolling wisps keeps the vent readable.
    rho=max(rho,.42*(1.-smoothstep(.18,1.05,length(q)/r))*(1.-smoothstep(.42,.78,z)));
    rho*=smoothstep(tail-.025,tail+.015,z)*(1.-smoothstep(head-.17,head+.023,z));
    rho*=1.-smoothstep(.44,.5,edgeDistance);
    alpha+=rho*fall*ds*19.5;
    heat+=rho*fall*ds*(1.-z)*9.;
#else
    // The cast envelope remains authoritative even for detached flecks.
    float along=dot(reachCoord,vec4(p,1.));
    float lateral=abs(dot(lateralCoord,vec4(p,1.)));
    float limit=mix(originRatio,1.,clamp(along,0.,1.));
    // A straight strip clipped by the range circle for the single arm.
    // The double stream uses the same widening sides as the Q preview.
    float across=lateral*arcRatio;
    if(lateral>=limit||along*along+across*across>1.)continue;
    float fade=smoothstep(.0,.105,limit-lateral)*(1.-smoothstep(.425,.50,max(abs(p.x),abs(p.y))));
    fade*=1.-smoothstep(.93,1.,z);
    // A rounded, streaked front on ignition. The leading centre reaches
    // each position first, then the outer folds catch up.
    if(visibleHead<1.10){
      vec2 edge=p.xy/(.045+.38*z);
      float lag=ignition*(.095*dot(edge,edge)+.070*(.5-rush.g)+.038*cut.r);
      fade*=smoothstep(0.,.095,visibleHead-z-lag);
    }
    // Only a detached plume has a nonzero tail. Let the irregular trailing
    // edge overtake the tips while the noise continues travelling forward.
    if(tail>0.){
      float tear=clamp(.25*arch.g+.14*cut.r+.10*thread.b,-.10,.035);
      fade*=smoothstep(0.,.12,z-tail+tear);
      fade*=1.-tail*smoothstep(.06,.50,bite+.30*bristle.g);
    }
    if(z<.21){
      vec3 lip=crown(p,ignition,rush.r+.75*bristle.g+.45*grain);
      float light=lip.x*fade;
      glow=max(glow,lip.z*fade*.66);
      alpha=max(alpha,max(light,glow));
      heat=max(heat,lip.y*light);
      pigment=max(pigment,.65*light);
      if(alpha>.13 && firstSurface<0.)firstSurface=float(i);
    }
    if(z>.5){
      vec2 shard=fragments(p)*fade;
      alpha=max(alpha,shard.x);
      pigment=max(pigment,shard.y);
      if(shard.x>.13 && firstSurface<0.)firstSurface=float(i);
    }
    vec4 bent=flameSpace(p);
    q=bent.xy;
    if(q.x*lateralCoord.w<0.)q.x*=1.-(inward+.09*(1.-basic))*smoothstep(.04,.48,z);
    float flare=smoothstep(.09,.41,z);
    float radius=mix(.041,.026,heatLevel)+(.313+.035*heatLevel)*z+.088*z*(1.-z);
    float trail=travel(bent.z)*1.25-tt;
    radius*=mix(.78,1.,flare)*(1.+(.09+.17*flare)*bent.w+.19*flare*sweep.g);
    vec2 uv=q/radius;
    uv-=grainWeight*(sweep.xy*.53+bristle.xy*.095);

    float awaken=smoothstep(.027,.158,z);
    float local=1.-smoothstep(.34,.59,z);
    float grow=local*awaken;
    uv-=grow*(arch.xy*1.11+.21*cut.xy);
    uv/=1.+grow*(.015+arch.z*.42+.17*cut.z);
    if(dot(uv,uv)>4.8)continue;

    // Three independent streams of crests share the original volume.
    float advect=tonguePhase(z);
    float wave=advect+.032*min(dot(uv,uv),3.6)+grow*(.097*arch.r+.029*cut.b+.008*thread.g);
    vec2 laneUV=uv+grow*(.29*cut.yx+.067*thread.xy);
    float top=tongue(laneUV,wave,3.38,.72,seed*1.51,.88);
    float lower=tongue(laneUV,wave+.074*z-.036*clock,3.89,-.76,seed+.56,.89);
    float middle=tongue(laneUV,wave+.042*z+.041*clock,4.68,0.,seed*1.29+.83,.94);
    float plume=max(max(top,lower),middle);

    // Sample in expanding coordinates. Each mark is carried forward while
    // its cross-section opens out with the jet, including during a strafe.
    float open=smoothstep(.025,.211,z);
    vec3 f=vec3(uv*.31,trail)+vec3(seed,seed*.41,seed);
    vec4 flow=wind(f*vec3(1.25,1.25,.59)+vec3(0.,.08*clock,.0));
    vec4 stroke=textureLod(noiseMap,f+vec3(flow.xy*.036,0.),0.);
    float ink=stroke.a;
    float r=length(uv+open*flow.xy*.46);
    float brush=ink+.53*flow.b+.17*(stroke.g-.5);
    float tip=smoothstep(.52,.98,bent.z-.21*flow.r-.11*sweep.y);
    float flick=.84*sweep.z+.23*bristle.r+grain*.15;
    float body=1.-r+open*(.54*brush-.15+.78*flick)-tip*(1.54-.39*ink);
    body+=open*(1.-flare)*(.66*rush.b+.49*bristle.r);
    body+=smoothstep(.32,.8,z)*(.53*bristle.y+.39*grain+.38*flow.g-.08);

    float mixIn=.36*flow.r+.22*bristle.r+.16*grain+.41*brush+.27*thread.b;
    float ridge=max(body-.061,plume+.12);
    body=mix(body,ridge+mixIn-.33*bite,grow);

    float dense=smoothstep(-.06,.15,body);
    float halo=(.27-.12*grow)*smoothstep(-.72+.22*grow,.03,body);
    // Small paint dabs can separate from the main body. Keep their motion
    // coupled to the same field; the gameplay border still cuts them off.
    float fleck=smoothstep(.64,.82,ink+.115*grain-.054*r*r-.12*tip*tip)*smoothstep(.22,.45,z);
    float cover=fade*max(fleck,mix(halo,1.,dense));
    if(heatLevel>0.){
      float band=1.-smoothstep(bandEnd-.19,bandEnd,z+.13*flow.r+.09*arch.b);
      mantle=max(mantle,band*cover*dense*(1.-smoothstep(.34,1.04,r)));
    }
    // Warm air around the root, fading to a team-coloured penumbra.
    float haze=.21*(1.-smoothstep(.28,1.,z))*(1.-smoothstep(.44,1.91,r));
    glow=max(glow,haze*fade);
    // Keep the strongest painted layer along the ray. Averaging all layers
    // turns the blue team into pale mist and blurs the forked front.
    alpha=max(alpha,max(cover,glow));
    float band=.44-.32*r+brush*.69-.48*tip+open*(flick*.76-.04);
    pigment=max(pigment,band*cover);
    flecks=max(flecks,fade*fleck);
    float span=.345+.172*heatLevel-.035*basic;
    float core=1.17-bent.z/span-r*.78+open*(.55*brush-.14+flick*.68+.33*flow.r);

    // The unbroken core ends near the source. Hot lobes can overlap
    // without reconstructing the old straight strip through every gap.
    float shortCore=max(1.27-z*7.79-r*1.09+.53*rush.g,1.62-z*10.13-1.78*r+.28*rush.b);
    float tongueHeat=plume*.91+.022+.88*mixIn-.48*bite+.14*thread.g+.18*cut.x;
    float relief=(1.-smoothstep(.245+.043*heatLevel,.525+.10*heatLevel,z+.205*arch.r+.089*cut.x+.036*thread.y+.038*r));
    float tongues=max(shortCore,(tongueHeat+.086*heatLevel-.136*z)*relief);
    float strong=core*(.71-.23*awaken+.52*smoothstep(.26,.55,z));
    strong+=grow*(.34*arch.r+.32*cut.b-.38*bite);
    core=max(tongues,strong);
    // Cool moving fissures between overlapping crests.
    core-=grow*max(0.,.21*cut.b+.36*thread.b+.21*flow.g+.26*bite-.04);
    core+=grow*.09*(1.-smoothstep(.3,1.05,r));
    heat=max(heat,core*cover);
#endif
    if(alpha>.13 && firstSurface<0.)firstSurface=float(i);
  }
  if(alpha<.002)discard;
  // Approximate the front of the visible plume for depth testing. A solid
  // object in front must not be covered by the empty bounding box.
  float sampleIndex=firstSurface<0.?float(N)*.5:firstSurface;
  vec3 surface=entry-vec3(0.,0.,.5)+dir*(start+(sampleIndex+offset)*stepSize);
#ifndef VAPOR
  // Pull burning attack-flame depth toward the camera along -dir past target building hulls
  // (up to ~166 world units = 12.8 suit metres) so tall 3/4 structures being torched never
  // swallow or cover the flame jet from any angle, while keeping z~0 anchored at the gauntlets.
  surface-=dir*(smoothstep(.03,.18,mid.z)*12.8);
#endif
  vec4 clip=projectionMatrix*modelViewMatrix*vec4(surface,1.);
  gl_FragDepth=clamp(.5+.5*clip.z/clip.w,0.,1.);
#ifdef VAPOR
  vec3 col=mix(tint,vec3(.66,.71,.75),.23+.35*clamp(heat,0.,1.));
  float opacity=(1.-exp(-alpha))*power*.95;
#else
  pigment+=grainWeight*(.35*grain+.16*bristle.r);
  float cooling=1.-smoothstep(.0,.68,tail);
  vec3 col=paint(max(pigment,.53*flecks),heat*cooling,mantle*cooling,basic,charge);
  vec3 aura=mix(vec3(1.,.48,.023),tint,smoothstep(.14,.48,mid.z));
  col=mix(aura,col,smoothstep(.13,.54,alpha));
  float opacity=alpha*min(1.,power*1.12);
#endif
  gl_FragColor=vec4(col,opacity);
  #include <colorspace_fragment>
}`

export {volumeVS,volumeFS}
