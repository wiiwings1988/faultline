// The spiral follows the projected rim of the central table. Distances
// are measured in viewport heights in the plane of the glass.
export const tableRift = `
uniform vec4 rift; // projected centre, progress, radius

// Continuous noise around the seam of a cylindrical sheet of gas.
float spiralHash(vec2 point) {
  vec3 q=fract(point.xyx*vec3(.1031,.11369,.13787));
  q+=dot(q,q.yzx+19.19);
  return fract((q.x+q.y)*q.z);
}
float gas(vec2 p,float repeatX) {
  vec2 cell=floor(p),blend=fract(p);
  blend=blend*blend*(3.-2.*blend);
  vec2 lo=vec2(mod(cell.x,repeatX),cell.y);
  vec2 hi=vec2(mod(cell.x+1.,repeatX),cell.y);
  return mix(mix(spiralHash(lo),spiralHash(hi),blend.x),
             mix(spiralHash(lo+vec2(0.,1.)),spiralHash(hi+vec2(0.,1.)),blend.x),blend.y);
}

// Short bright heads lead the tails down logarithmic paths. Each layer
// starts at a different depth, with a different orbital speed.
float dustStream(float azimuth,float depth,float speed,float count,float phase) {
  float lane=count*fract(azimuth+phase);
  vec3 h=fract((floor(lane)+phase*19.)*vec3(.1031,.11369,.13787));
  h+=dot(h,h.yzx+19.19);
  h=fract((h.xxy+h.yzz)*h.zyx);
  float x=abs(fract(lane)-.5);
  float w=.032+.104*h.y;
  float thread=1.-smoothstep(0.,w,x);
  float glow=1.-smoothstep(0.,min(.49,w*3.3),x);
  float axis=fract(depth*(.71+h.y*.54)+speed*(1.3+h.z)+h.x);
  float tail=smoothstep(0.,.022,axis)*(1.-smoothstep(.022,.10+.28*h.x,axis));
  return (thread+.15*glow)*tail*mix(.08,1.,h.z*h.z);
}

// The table can occlude the last streaks as well as the landing pulse.
float aboveGlass(){
  float y=(viewToWorld*vec4((vUv-.5)*pixelScale/px,-linearZ(vUv),1.)).y;
  return 1.-smoothstep(1.01,1.16,y);
}

// Premultiplied light and opacity. First expose the bronze casing, then
// pull the OUTER ends of the streams onto the glass. The centre stays open.
vec4 crossRift(vec2 p,vec2 axes) {
  float u=rift.z, r=length(p);
  float gap=r-mix(-.17,rift.w*1.44,smoothstep(.28,.45,u));
  float pull=smoothstep(.375,.68,u);
  float reach=length(axes*(.5+abs(rift.xy-.5)));
  float span=(reach+.24-rift.w)*(1.-pull);
  float distanceToGlass=r-rift.w;
  if(distanceToGlass>=span || (gap<=-.16 && distanceToGlass<-.012))return vec4(0.);
  float angle=atan(p.y,p.x+1.e-6)*.15915494;
  float flow=pow(u/.69,1.85);
  // Advect the filaments with the shrinking envelope. Their angular
  // phase still advances clockwise while the field levels out.
  float depth=log(max(.008,r+.011))+.72*pull;
  float winding=mix(.15,.39,smoothstep(.04,.52,u));
  // Positive time here is clockwise in the final, Y-up image. The
  // logarithmic depth makes the orbit bend tightly at the throat.
  float orbit=angle-winding*depth+1.22*flow;
  float scroll=depth*2.25+flow*6.;
  float drift=gas(vec2(orbit*6.,scroll*.81),6.);
  float bend=orbit+.054*(drift-.5);
  float billow=gas(vec2(bend*17.,scroll+3.),17.);
  float mist=gas(vec2(bend*41.,scroll*2.2),41.);
  float filaments=gas(vec2(bend*114.,scroll*3.25),114.);
  float spiral=.5+.5*cos(18.849556*bend+1.9*drift+.58*billow);
  float secondary=.5+.5*cos(31.41593*orbit-3.4*flow+1.7*drift);
  float gasLight=(.15+.62*billow+.33*mist+.27*filaments);
  float filament=pow(spiral,5.)*pow(filaments,2.);
  float cloud=gasLight*(.14+.54*spiral*spiral+.24*secondary*secondary);
  float boost=smoothstep(.015,.25,u);
  float throat=rift.w;
  float rim=abs(r-throat);
  float falloff=.33+.67*exp(-1.85*rim);
  vec3 deep=vec3(.003,.005,.026);
  vec3 blue=mix(vec3(.102,.055,.61),vec3(.02,.57,1.03),smoothstep(.14,.88,mist+.25*drift));
  vec3 light=vec3(.32,1.02,1.40);
  vec3 color=deep+falloff*blue*(cloud*cloud*1.21+.32*filament);
  color+=light*pow(spiral,12.)*(.031+.35*mist)*gasLight*falloff;
  float amber=pow(.5+.5*cos(12.56637*bend+6.8*flow+.58*billow),15.);
  color+=vec3(1.5,.49,.095)*amber*pow(mist,2.)*gasLight*falloff;
  float detail=smoothstep(.045,.21,r);
  float ice=dustStream(orbit-.945*flow,depth,flow,127.,.19);
  float gold=dustStream(orbit-.89*flow+.043*depth,depth,flow,59.,.71);
  color+=detail*(light*ice*2.+vec3(1.8,.72,.22)*gold*1.65);
  float inner=1.-smoothstep(throat*.54,throat+.007,r);
  color=mix(color,deep*.13,inner);
  color+=light*(.55+.66*spiral)*(.61*exp(-rim*29.)+.68*exp(-rim*228.));
  color*=mix(.32,1.,boost);
  // Stagger the tips along the arms, so the floor appears between them.
  float arm=clamp(.64*spiral+.22*secondary+.14*mist,0.,1.);
  float tip=span*(1.-.48*smoothstep(.375,.50,u)*(1.-arm));
  float feather=max(.001,min(.23,.48*tip));
  float tail=1.-smoothstep(tip-feather,tip,distanceToGlass);
  float eye=smoothstep(-.13,.09,gap);
  float land=smoothstep(.415,.61,u);
  float opacity=eye*tail*(1.-smoothstep(.49,.64,u));
  // Over the metal only the luminous strands remain. They meet the ring
  // without dragging the dark space or the room back across the table.
  float strand=smoothstep(-.012,.026,distanceToGlass);
  if(u>.41 && rim<.15)strand*=aboveGlass();
  color*=tail*mix(eye,strand*(.48+1.28*arm),land)*(1.-smoothstep(.654,.68,u));
  if(u>.28 && abs(gap)<.16){
    vec2 twist=vec2(-p.y*px.x/px.y,p.x);
    vec3 wake=texture2D(broad,vUv+twist*.21*exp(-abs(gap)*9.)).rgb;
    color+=(light*.24+min(wake,vec3(1.2))*.73)*exp(-abs(gap)*25.)*
      (1.-smoothstep(.10,.16,abs(gap)))*tail*(1.-land);
  }
  return vec4(color,opacity);
}

// The last orbit of light strikes the glass, behind the raised ridge and
// the combatants. Reconstruct height from the room's orthographic depth.
vec3 glassPulse(vec2 p,float rim){
  float visible=aboveGlass();
  float beat=(rift.z-.68)*21.;
  float glint=.82+.18*cos(3.*atan(p.y,p.x)+rift.z*39.);
  float light=.69*exp(-rim*40.)+1.1*exp(-rim*310.);
  return vec3(.32,1.02,1.40)*visible*glint*exp(-beat*beat)*light*(1.-smoothstep(.06,.09,rim));
}
`
