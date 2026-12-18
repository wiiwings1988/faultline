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
out vec2 st;
flat out int surface;
flat out int limb;
void main(){
  mat4 m=pose[int(info.x+.5)];
  vec4 pos=m*vec4(vertex,1.);
  P=pos.xyz;
  N=transpose(basis)*mat3(m)*normal;
  albedo=color;
  st=uv;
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
in vec2 st;
flat in int surface;
flat in int limb;
uniform float flare;
uniform float time;
void main(){
 vec3 n=normalize(N);if(n.z<0.)n=-n;
 float u=st.x,v=st.y;
 float detail=(1.-field*.78)*(1.-smoothstep(.002,.026,max(fwidth(u),fwidth(v))));
 float curve=v+.009*noise2d(st*vec2(4.,17.));
 float growth=noise2d(vec2(u*7.,curve*61.));
 float cloud=noise2d(st*vec2(14.,23.));
 float hair=noise2d(vec2(u*16.,curve*201.))*detail;
 float grit=noise2d(st*vec2(154.,333.))*detail;
 float speck=noise2d(st*vec2(57.,142.))*detail;
 float scratch=(1.-smoothstep(.02,.18,abs(fract(curve*64.+.5+.42*growth)-.5)))*smoothstep(.26,.69,cloud)*detail;
 vec3 norm=normalize(n+vec3(.023*cloud+.04*hair+.034*grit,.044*growth-.048*hair+.04*grit,.035*speck));
 vec3 color=albedo;
 if(surface==0)color*=vec3(.61+.25*smoothstep(0.,.32,color.r-color.b),.71,.85);
 if(surface==1)color*=vec3(.69,.66,.65);
 if(surface==2)color*=vec3(1.09,1.12,1.14);
 color*=1.+.053*cloud+.072*growth+.065*hair+.068*grit+.09*speck+.12*scratch;
 vec3 key=normalize(vec3(-.52,.81,.57)),halfway=normalize(key+vec3(0,0,1));
 float kd=sat(dot(norm,key));
 float sh=shadeAt(P,(.00048+.00132*(1.-kd))*(1.+field*.6),.00039);
 float sky=.5+.5*n.y, fresnel=sq(1.-n.z);
 float bounce=sat(dot(norm,normalize(vec3(.57,-.66,.35))));
 float ice=sat(dot(norm,normalize(vec3(-.91,.22,-.50))));
 float gold=sat(dot(norm,normalize(vec3(.8,.45,-.52))));
 float gloss=surface==0?1.:surface==1?.62:surface==2?.62:surface==4?1.3:.48;
 float sp=pow(sat(dot(norm,halfway)),16.);
 float shine=sp*(.052+(.49+.13*growth)*pow(sp,8.));
 float strip=pow(sat(1.-sq(norm.x+.10)*.48-sq(norm.y-.43)*3.2),16.);
 float cool=pow(sat(1.-sq(norm.x+.76)*3.4-sq(norm.y-.18)*.95),4.);
 float warm=pow(sat(1.-sq(norm.x-.71)*5.-sq(norm.y-.35)*.80),4.);
 vec3 spec=vec3(.79,.81,1.)*(shine+.105*strip)*sh
   +vec3(.31,.65,1.)*(.095*cool+1.28*ice*ice)
   +vec3(1.,.67,.36)*(.068*warm+1.04*gold*gold)
   +vec3(1.,.49,.22)*(.28*bounce*fresnel+.018*pow(bounce,8.));
 vec3 direct=vec3(.94,.92,1.15)*(.195+sky*.11)+vec3(1.02,.99,1.)*(.31+.58*kd)*(.32+.68*sh)
             +vec3(.27,.12,.046)*bounce;
 vec3 result=color*direct+(spec+vec3(.095,.081,.15)*fresnel*(.42+.58*sky)+vec3(.12,.071,.033)*scratch)*gloss;
 if(surface==3){
   float heat=smoothstep(.04,.90,n.z*.70+.09+cloud*.17+speck*.12+.07*sin(time*3.+u*2.));
   result=mix(vec3(1.12,.25,.025),vec3(1.36,1.04,.38),heat);
 }else if(surface!=2) result*=.78+.28*sat(dot(result,vec3(.65,.35,.35)));
 if(limb==4||limb==6){
   float edge=surface==2 ? .58+.36*(1.-n.z)+.09*growth : .14;
   result+=flare*edge*vec3(1.0,.425,.065);
 }
 if(surface==3)result+=flare*vec3(.06,.34,.125);
 frag=vec4(result*(1.04+field*.16)+vec3(.009,.005,.012),surface==3?1.:.46);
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
 float factor=mix(1.,3.9,field);
 vec2 p=world.xz/factor;
 float rad=length(p), angle=atan(p.y,p.x);
 float fade=1.-smoothstep(4.25,11.,rad);
 vec2 rock=world.xz+vec2(stride,0.);
 float tex=noise2d(rock*2.)*.012+noise2d(rock*8.)*.011+noise2d(rock*30.)*.014+noise2d(rock*117.)*.011;
 float mottle=noise2d(rock*.53+.64*noise2d(rock*1.41))*.024;
 vec3 col=vec3(.027,.039,.056)+vec3(.043,.067,.102)*exp(-.061*dot(p,p));
 col+=vec3(.026,.06,.107)*exp(-.095*dot(xy/factor-vec2(-2.1,.9),xy/factor-vec2(-2.1,.9)));
 col+=vec3(.12,.048,.026)*exp(-.084*dot(xy/factor-vec2(3.6,.7),xy/factor-vec2(3.6,.7)));
 col+=(tex+mottle)*vec3(.72,.90,1.)*fade;
 float ring=length(p);
 float bodyAO=exp(-sq(p.x*.52)-sq(p.y*.84));
 if(field<.5){
  float blade=band(angle*6./3.14159265,.37);
  float plate=1.-smoothstep(4.12,4.15,ring);
  col+=plate*vec3(.038,.043,.05);
  col*=1.-.46*line(ring-3.94,.030)-.42*line(ring-4.09,.034);
  col+=vec3(.17,.20,.24)*(line(ring-3.9,.008)+line(ring-4.15,.008))*.57;
  float marks=line(ring-3.74,.056)*band(angle*80./3.14159265,.085);
  float major=line(ring-3.68,.135)*band(angle*8./3.14159265,.014);
  col+=vec3(.9,.57,.255)*(line(ring-4.01,.011)*blade*.51+marks*.26+major*.72);
  col+=vec3(.15,.194,.235)*line(ring-3.49,.005)*.52;
  float joint=line(sin(angle*8.)*ring,.012)*smoothstep(3.48,3.52,ring)*(1.-smoothstep(4.09,4.14,ring));
  col*=1.-joint*.8;
 }else{
  vec2 tile=abs(fract(rock/5.+.5)-.5);
  col+=vec3(.021,.034,.047)+vec3(.045,.067,.08)*(line(tile.x,.001)+line(tile.y,.001));
  vec2 cell=world.xz-clamp(floor(world.xz/unitGrid+.5*vec2(4.,3.))-.5*vec2(3.,2.),vec2(-1.5,-1.),vec2(1.5,1.))*unitGrid;
  bodyAO=exp(-sq(cell.x*.50)-sq(cell.y*.83));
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
 rgb*=1.-min(.58,occ*.079)*step(.25,c.a)*(1.-field*.45);
 rgb+=vec3(.91,.27,.024)*min(.83,glow/11.);
 vec2 v=(screen-.5)*2.;
 rgb*=1.-.22*smoothstep(.46,1.94,dot(v,v));
 frag=vec4(rgb,1.);
}
`
