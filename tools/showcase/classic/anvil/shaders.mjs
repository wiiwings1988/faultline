const header=`#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`
export const meshVert=header+`
layout(location=0) in vec3 vertex;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 color;
layout(location=3) in vec2 uv;
layout(location=4) in vec2 info;
uniform mat4 pose[19], proj;
uniform mat3 basis;
out vec3 P,N,albedo;
out vec3 unposed;
flat out int surface;
flat out int limb;
void main(){
  mat4 m=pose[int(info.x+.5)];
  vec4 pos=m*vec4(vertex,1.);
  P=pos.xyz;
  N=transpose(basis)*mat3(m)*(normal/vec3(dot(m[0].xyz,m[0].xyz),dot(m[1].xyz,m[1].xyz),dot(m[2].xyz,m[2].xyz)));
  albedo=color;
  unposed=vertex;
  surface=int(info.y+.5); limb=int(info.x+.5);
  gl_Position=proj*pos;
}
`
export const shadowFrag=header+`void main(){}`
export const quadVert=header+`
out vec2 screen;
void main(){
  screen=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
  gl_Position=vec4(screen*2.-1.,0.,1.);
}
`
const common=`
uniform sampler2D shadows,noiseMap;
uniform mat4 sun;
uniform float field;
out vec4 frag;
float sat(float x){return clamp(x,0.,1.);}
float sq(float x){return x*x;}
float noise2d(vec2 p){return texture(noiseMap,p/256.).x*2.-1.;}
float shadeAt(vec3 p,float bias,float radius){
  vec3 q=(sun*vec4(p,1.)).xyz*.5+.5;
  if(any(greaterThan(abs(q.xy-.5),vec2(.498))))return 1.;
  float f=0.;
  for(int i=0;i<12;i++){
    float a=float(i)*2.399963;
    vec2 off=vec2(cos(a),sin(a))*sqrt(float(i)+.5)*radius;
    f+=step(q.z-bias,texture(shadows,q.xy+off).r);
  }
  return f/12.;
}
`
export const meshFrag=header+common+`
in vec3 P,N,albedo;
in vec3 unposed;
flat in int surface;
flat in int limb;
uniform float flare;
uniform float time;
uniform mat3 basis;
float fourth(float t){return sq(sq(sat(t)));}
void main(){
 vec3 n=normalize(N);if(n.z<0.)n=-n;
 // The grain is anchored to each rigid part, so the walking motion never
 // slides a painted surface through a stationary texture.
 vec2 p=vec2(unposed.x-.89*unposed.z-.18*unposed.y,unposed.y+.19*unposed.x+.32*unposed.z);
 float full=(1.-field*.65)*(1.-smoothstep(.008,.038,max(fwidth(p.x),fwidth(p.y))));
 float stain=noise2d(p*6.8),grain=noise2d(p*27.),fine=noise2d(p*128.+3.)*full;
 float brush=noise2d(vec2(p.x+p.y*.33,p.y-p.x*.079)*vec2(9.,140.))*full;
 float chip=noise2d(p*vec2(38.,56.)+7.);
 float edge=sat((length(dFdx(n))+length(dFdy(n)))*1.3);
 float cut=noise2d(vec2(p.x+.77*p.y,p.y-.77*p.x)*vec2(5.,128.));
 float scratches=smoothstep(.78,.93,cut)*smoothstep(.08,.58,noise2d(p*vec2(18.,19.)))*full;
 float flecks=smoothstep(.79,.94,noise2d(p*vec2(86.,105.)))*full;
 float wear=smoothstep(1.50,2.,.54*stain+chip+.66*grain+1.22*edge)*full;
 float soot=smoothstep(.87,1.24,grain+.75*stain);
 bool paint=surface==0, rubber=surface==1,alloy=surface==2,brass=surface==4,glass=surface==5;
 float rough=paint?1.:rubber?1.7:glass?.05:.67;
 vec3 norm=normalize(n+vec3(.011*grain+.012*fine,.006*stain-.014*brush,.01*grain)*rough);
 vec3 r=reflect(vec3(0.,0.,-1.),norm);
 float fr=sq(1.-abs(n.z));
 float ry=(basis*r).y;
 float sky=smoothstep(-.12,.92,ry);
 float tint=sat(.5+.5*(basis*norm).y);
 vec3 key=normalize(vec3(-.52,.81,.57)),halfway=normalize(key+vec3(0,0,1));
 float kd=sat(dot(norm,key));
 float sh=shadeAt(P,(.00052+.00148*(1.-kd))*(1.+field*.6),.00040);
 float bounce=sat(dot(norm,normalize(vec3(.57,-.66,.35))));
 float ice=sat(dot(norm,normalize(vec3(-.91,.22,-.50))));
 float gold=sat(dot(norm,normalize(vec3(.8,.45,-.52))));
 float grit=.021*stain+.028*grain+.032*fine;
 vec3 base=albedo*(1.+grit*(glass?.4:paint?1.05:1.2)+(alloy?.071:.014)*brush-.09*soot-.15*flecks);
 base=mix(base,vec3(.41,.36,.32),sat(1.-P.y*.98)*(.18+.07*grain));
 if(paint||brass)base=mix(base,vec3(.52,.54,.56),wear*.56);
 vec3 diffuse=base*(vec3(.13,.15,.19)+vec3(.14,.165,.19)*tint
   +vec3(.98,1.,1.04)*(.245+.669*kd)*(.29+.71*sh)+vec3(.265,.132,.049)*bounce);
 float sp=pow(sat(dot(norm,halfway)),16.);
 float shine=sp*(.035+sq(sp)*(.05+.43*fourth(sp)));
 float box=fourth(1.-.72*sq(r.x+.39)-11.6*sq(r.y-.76));
 float strip=fourth(1.-78.*sq(r.x+.87)-.62*sq(r.y-.24));
 float fill=fourth(1.-48.*sq(r.x-.82)-.71*sq(r.y-.44));
 vec3 spec=vec3(.83,.94,1.)*(shine+.166*box)*sh
   +vec3(.38,.78,1.)*(.78*sq(ice)+.084*strip+.021*sky)
   +vec3(1.,.56,.235)*(.85*sq(gold)+.060*fill+.136*bounce*fr)
   +vec3(.27,.33,.38)*fr*(.18+.48*tint);
 vec3 result;
 if(glass){
   float v=ry-.148*(P.y-3.97)+.064*P.x;
   float u=r.x+.09*dot(P,basis[0]);
   vec3 tintGlass=mix(vec3(.021,.064,.089),vec3(.18,.45,.65),smoothstep(-.19,.08,v));
   tintGlass=mix(tintGlass,vec3(.016,.086,.159),smoothstep(0.,.855,v)*.9);
   float horizon=1.-smoothstep(0.,.071,abs(v-.031));
   float tape=(1.-smoothstep(0.,.048,abs(u-.49*v+.76)))*smoothstep(-.13,.126,v);
   float rail=(1.-smoothstep(0.,.077,abs(u-.49*v-.39)))*smoothstep(-.066,.267,v);
   float ray=fourth(1.-56.*sq(v-.59-.26*u)-.81*sq(u+.42));
   result=(tintGlass+vec3(.21,.43,.54)*(horizon*.45+tape*.45+rail*.74+ray*.92)
     +vec3(.025,.10,.14)*sat(1.-v*v)+spec*.66)*(.77+.24*sh)+base*.24;
 }else if(surface==3){
   float heat=sat(.29+.62*n.z+.24*grain+.06*sin(3.*time+unposed.y*4.));
   result=mix(vec3(.034,.80,1.16),vec3(.78,1.43,1.5),heat);
 }else{
   float gloss=paint?.79:rubber?.32:alloy?1.27:1.;
   result=diffuse*(rubber?.88:1.)+spec*gloss*(.93+.08*grain-.11*soot);
   if(alloy||brass){
     float band=fourth(1.-17.*sq(ry-.32));
     float white=smoothstep(-.14,.11,ry);
     float flatlight=1.-smoothstep(-.756,-.34,ry);
     vec3 env=vec3(.135,.23,.30)*white+vec3(.33,.39,.43)*band+vec3(.23,.176,.132)*flatlight;
     result+=env*mix(vec3(1.),base,.66)*(alloy?.72:.41)*(.26+.74*sh);
   }
   result+=vec3(.74,.81,.94)*gloss*(.092*edge+.18*wear+.264*scratches+.148*flecks);
 }
 if(surface!=3)result*=.78+.237*sat(dot(result,vec3(.39,.73,.26)));
 if(limb==5||limb==6){
   float power=surface==3?1.:alloy?.25:paint?.132:.068;
   result+=vec3(.39,.96,1.)*(flare*power*(1.+fr));
 }
 frag=vec4(result*(1.03+field*.135)+vec3(.005,.01,.013),surface==3?1.:.46);
}
`

export const groundFrag=header+common+`
in vec2 screen;
uniform mat3 basis;
uniform vec3 center;
uniform vec4 framing;
uniform float stride;
uniform vec2 unitGrid;
float line(float value,float size){
 float aa=max(.0001,fwidth(value)*.6);
 return 1.-smoothstep(max(0.,size-aa),size+aa,abs(value));
}
float band(float u,float r){return 1.-smoothstep(r,r+.02,abs(fract(u+.5)-.5));}
void main(){
 vec2 xy=(screen*2.-1.-framing.zw)*framing.xy*.5;
 vec3 a=center+basis[0]*xy.x+basis[1]*xy.y;
 vec3 world=a-basis[2]*a.y/basis[2].y;
 float factor=mix(1.,4.6,field);
 vec2 p=world.xz/factor;
 float rad=length(p), angle=atan(p.y,p.x);
 float fade=1.-smoothstep(4.25,11.,rad);
 vec2 rock=world.xz+vec2(stride,0.);
 float tex=noise2d(rock*2.)*.012+noise2d(rock*8.)*.011+noise2d(rock*30.)*.014+noise2d(rock*117.)*.011;
 float mottle=noise2d(rock*.53+.64*noise2d(rock*1.41))*.024;
 vec3 col=vec3(.023,.041,.052)+vec3(.042,.077,.091)*exp(-.061*dot(p,p));
 col+=vec3(.021,.091,.116)*exp(-.095*dot(xy/factor-vec2(-2.1,.9),xy/factor-vec2(-2.1,.9)));
 col+=vec3(.107,.055,.022)*exp(-.084*dot(xy/factor-vec2(3.6,.7),xy/factor-vec2(3.6,.7)));
 col+=(tex+mottle)*vec3(.72,.90,1.)*fade;
 float ring=length(p);
 float bodyAO=exp(-sq(p.x*.66)-sq(p.y*.54));
 if(field<.5){
  float blade=band(angle*6./3.14159265,.37);
  float plate=1.-smoothstep(4.12,4.15,ring);
  col+=plate*vec3(.038,.043,.05);
  col*=1.-.46*line(ring-3.94,.030)-.42*line(ring-4.09,.034);
  col+=vec3(.17,.20,.24)*(line(ring-3.9,.008)+line(ring-4.15,.008))*.57;
  float marks=line(ring-3.74,.056)*band(angle*80./3.14159265,.085);
  float major=line(ring-3.68,.135)*band(angle*8./3.14159265,.014);
  col+=vec3(.16,.79,.82)*(line(ring-4.01,.012)*blade*.72+marks*.25)+vec3(1.,.7,.31)*major*.84;
  col+=vec3(.15,.194,.235)*line(ring-3.49,.005)*.52;
  float joint=line(sin(angle*8.)*ring,.012)*smoothstep(3.48,3.52,ring)*(1.-smoothstep(4.09,4.14,ring));
  col*=1.-joint*.8;
  float lane=1.-smoothstep(.12,.16,abs(abs(p.y)-2.63));
  float track=band((rock.x+.84*rock.y)*1.66,.18);
  col+=vec3(.49,.32,.104)*track*lane*(1.-smoothstep(3.12,3.25,ring))*.47;
  float seam=line(fract(rock.x*.45+.5)-.5,.003)+line(fract(rock.y*.45+.5)-.5,.003);
  col*=1.-seam*.27*(1.-smoothstep(3.46,3.51,ring));
  float pale=exp(-sq((ring-4.01)*9.))*blade;
  col+=vec3(.013,.072,.092)*pale;
 }else{
  vec2 tile=abs(fract(rock/5.+.5)-.5);
  col+=vec3(.021,.034,.047)+vec3(.045,.067,.08)*(line(tile.x,.001)+line(tile.y,.001));
  vec2 cell=world.xz-clamp(floor(world.xz/unitGrid+.5*vec2(4.,3.))-.5*vec2(3.,2.),vec2(-1.5,-1.),vec2(1.5,1.))*unitGrid;
  bodyAO=exp(-sq(cell.x*.64)-sq(cell.y*.54));
 }
 float direct=shadeAt(world,.001,.0018);
 col*=1.-.60*bodyAO;
 col*=.38+.62*direct;
 frag=vec4(mix(vec3(.017,.026,.045),col,fade),0.);
}
`
export const postFrag=header+`
in vec2 screen;
uniform sampler2D scene,depth;
uniform vec2 pixel;
uniform float scale,field;
out vec4 frag;
void main(){
 vec4 c=texture(scene,screen);
 float z=texture(depth,screen).r;
 vec3 rgb=c.rgb;
 float glow=0.,occ=0.;
 float deriv=min(.05,max(abs(dFdx(z)),abs(dFdy(z))));
 vec2 grad=vec2(dFdx(z),dFdy(z));
 if(deriv>.009)grad=vec2(0.);
 float r=clamp(1./(160.*scale),1.8,4.);
 for(int i=0;i<16;i++){
   float a=float(i)*2.39996, t=(float(i)+.5)/16.;
   vec2 dir=vec2(cos(a),sin(a));
   vec2 v=dir*(1.+t*t*min(40.,.015/scale));
   float nearZ=texture(depth,screen+pixel*v).r;
   float delta=z+dot(v,grad)-nearZ;
   occ+=smoothstep(scale*.66+length(v)*scale*.15,scale*3.5+length(v)*scale*.9,delta)*(1.-smoothstep(.012,.04,abs(z-nearZ)));
   glow+=smoothstep(.62,.95,texture(scene,screen+dir*pixel*(t*3.4*r)).a);
 }
 rgb*=1.-min(.58,occ*.079)*step(.25,c.a)*(1.-step(.9,c.a))*(1.-field*.45);
 rgb+=vec3(.045,.65,.78)*min(.82,glow/10.);
 vec2 v=(screen-.5)*2.;
 rgb*=1.-.22*smoothstep(.46,1.94,dot(v,v));
 frag=vec4(rgb,1.);
}
`
