// Only the portrait fittings translate between rules. The header and
// the owl stay in atlas coordinates on both plates.
export const jewels = /* glsl */`
  uniform float uPortraitShiftDx;
  // A polished sphere, a pointed moonstone or a cut crystal.
  const int ORB=0, LEAF=1, CUT=2;
  vec3 jewel(vec3 col, vec3 paint, vec2 q, int shape, vec3 tint, float delay, float gain) {
    float edge=shape==ORB ? dot(q,q) : abs(q.x)+mix(q.y*q.y,abs(q.y),shape==CUT ? .57 : .0);
    if (edge>1.08) return col;
    float mask=1.-smoothstep(.90,1.08,edge);
    float phase=mod(uTime-delay,5.2);
    float travel=clamp(phase/1.28,0.,1.);
    float fade=smoothstep(.0,.21,travel)*(1.-smoothstep(.73,1.,travel));
    vec3 normalG=vec3(q,sqrt(max(.01,1.-dot(q,q))));
    if (shape!=ORB) {
      vec3 facet=normalize(vec3(sign(q.x)*.57,sign(q.y)*.38,.78));
      normalG=normalize(mix(normalG,facet,shape==CUT ? .42 : .22));
    }
    // A narrow strip light and a small point source travel together.
    vec2 path=vec2(mix(-.91,.94,travel),-.24+.31*sin(3.7*travel-2.4));
    vec3 halfLight=normalize(vec3(path,sqrt(max(.04,1.-dot(path,path)))));
    float pin=pow(clamp(dot(normalG,halfLight),0.,1.),95.);
    float stripe=dot(normalG.xy-path,vec2(.90,.43));
    float sheen=exp(-90.*stripe*stripe)*(.48+.52*normalG.z);
    vec2 star=abs(q-path);
    float rays=exp(-4.*(star.x+star.y)-50.*min(star.x,star.y));
    // Retain the painted inclusions and leave headroom in the brightest areas.
    vec3 base=mix(col,paint,.69)*(.88+.055*sin(2.3*uTime-delay)+.065*uPulse);
    vec3 glint=gain*fade*(tint*(.62*sheen+.18*pin)+vec3(.99,.98,1.)*(1.9*pin+1.65*rays));
    return mix(col,base+(1.-base)*(1.-exp(-glint)),mask);
  }

  vec3 polishJewels(vec3 col, vec3 paint, vec2 p) {
    vec2 crest=p-vec2(uPortraitShiftDx,0.);
    #if defined(GROVE)
      if (abs(crest.x-1214.)>50.) return col;
      vec3 violet=vec3(.77,.69,1.);
      if (crest.y<410.) return jewel(col,paint,(crest-vec2(1221.5,364.))/38.3,ORB,violet,.06,1.24);
      return jewel(col,paint,(crest-vec2(1205.8,761.))/vec2(18.4,34.1),LEAF,violet,1.38,.92);
    #elif defined(WARBAND)
      if (abs(crest.x-1202.)>29. || crest.y<725.) return col;
      return jewel(col,paint,(crest-vec2(1202.,764.))/vec2(24.8,34.),CUT,vec3(1.,.72,.27),.43,1.13);
    #else
      vec3 frost=vec3(.58,.86,1.);
      if (p.y<160.) {
        // The tower shields and inlaid end caps of the upper rails.
        if (p.x>860. && p.x<1300.) {
          bool port=p.x<1086.;
          vec2 cap=port ? vec2(921.,92.) : vec2(1250.,92.);
          return jewel(col,paint,(p-cap)/vec2(11.,12.),CUT,frost,port ? 3.18 : 4.03,.74);
        }
        float centerX=p.x<1086. ? 98. : 2079.;
        return jewel(col,paint,vec2(p.x-centerX,p.y-89.)/vec2(12.,18.),CUT,frost,p.x<1086. ? 2.7 : 3.5,.79);
      }
      if (abs(crest.x-1206.)>138.) return col;
      if (crest.y>710.) return jewel(col,paint,(crest-vec2(1204.7,773.))/vec2(22.2,39.),CUT,frost,.10,1.14);
      if (crest.y<340.) return jewel(col,paint,(crest-vec2(1203.,303.))/vec2(10.,11.),CUT,frost,1.6,.8);
      bool west=crest.x<1200.;
      vec2 center=west ? vec2(1089.,455.7) : vec2(1324.4,456.);
      return jewel(col,paint,(crest-center)/vec2(13.4,16.),CUT,frost,west ? 1.02 : 2.04,.81);
    #endif
  }
`
