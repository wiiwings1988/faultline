// Rest-pose atlas in suit metres. The front elevation is laid out upright
// so scoring, chip clusters and high-contact edges land on individual panels.
export const span=3.36
const clamp=t=>Math.max(0,Math.min(1,t))
const {abs,min,max,cos,sin,sqrt}=Math
function edge(x,y) {
 const u=abs(x)
 let d=1
 if(u>1.2&&y>1.57&&y<2.55){
  d=min(abs(y-2.112),abs(y-1.614))
 }else if(y>2.64) d=u<.74?min(abs(y-3.025),abs(y-2.656-.24*(u-.367))):1
 else if(u>.562&&y>1.79) d=abs(y-2.073+.21*(u-.74))
 else if(u<.562&&y>1.57&&y<2.24){
  d=min(abs(y-1.84+.155*u),abs(y-1.62),u*1.75)
 }else if(u>.728&&y<1.62){
  const h=y-(x<0?0:.09)
  d=min(abs(h-.917),abs(h-1.058),abs(h-1.4),abs(h-1.51))
 }else if(u<.69&&y<1.4){
  const t=u-.44
  d=min(abs(y-1.218-.182*t),abs(y-.322+.091*t),abs(sqrt(t*t+(y-.72)**2)-.21))
 }
 return clamp(1-d/.062)**1.6
}
// Draw tapered, interrupted scores, with a dark undercut and a lit burr.
// Height goes into tangent-space normals, no runtime decals or extra meshes.
function scars(n,random,field,pit,shine){
 const scale=n/span
 function mark(x,y,L,angle,w,crater=false){
  const dx=cos(angle),dy=sin(angle),cx=(x/span+.5)*n,cy=(y+.05)*scale
  const l=L*scale,r=w*scale
  const ww=Math.ceil(abs(dx)*l+2*r+3),hh=Math.ceil(abs(dy)*l+2*r+3)
  for(let j=max(0,Math.floor(cy-hh));j<min(n,cy+hh);j++){
   for(let i=max(0,Math.floor(cx-ww));i<min(n,cx+ww);i++){
    const k=j*n+i,a=i-cx,b=j-cy
    const u=(dx*a+dy*b)/l
    if(abs(u)>1.15)continue
    const v=-dy*a+dx*b
    const grit=field[k],width=r*(1+grit*(crater?2.2:3.95))
    const dist=crater?sqrt((v/r)**2+u*u)*r-width:abs(v+grit*1.5+.53*sin(u*4))-width*clamp(1-u*u)
    const t=crater?1:clamp((1-abs(u))*3)
    const lip=clamp(1-abs(dist-1.05)*.66)*t
    const gouge=clamp(1-dist)*t*clamp(1.21+grit*(crater?1.8:4.5))
    pit[k]=max(pit[k],gouge)
    shine[k]=max(shine[k],lip)
   }
  }
 }
 // x, height, angle, half-length, half-width. Keep the crest and
 // stencilled digits clear. Leading shoulder and right gauntlet take most wear.
 for(const [x,y,a,l,w,hairs] of [
   [-.889,2.271,.93,.15,.009,7],
   [-.11,2.076,-.83,.143,.005,2],[.109,1.812,.34,.075,.003,0],
   [-1.152,1.457,.54,.158,.008,4],[-.814,.98,-1.13,.062,.003,2],
   [1.037,1.535,-.62,.079,.004,3],[-.391,1.102,-.63,.093,.006,1],
   [.493,.478,.61,.09,.006,2],[-.497,.405,.78,.073,.007,2],
   [.427,2.879,-.92,.127,.005,3],
   [-1.45,2.119,-.58,.134,.007,1],[1.352,1.154,.63,.083,.004,1]
 ]){
  mark(x,y,l,a,w)
  for(let j=0;j<hairs;j++){
   const t=(random()-.48)*l*1.58,h=(random()-.45)*.105
   mark(x+cos(a)*t-sin(a)*h,y+sin(a)*t+cos(a)*h,l*(.12+random()*.62),a+(random()-.5)*.23,w*(.08+random()*.36))
  }
 }
 for(const [x,y,r] of [[-.988,2.117,.016],[.105,1.963,.012],[.541,1.111,.017],[-.32,2.89,.013],[-1.015,.99,.011],[1.39,2.305,.015]]){
  mark(x,y,r*1.12,.2,r,true)
  for(let j=0;j<6;j++){
   const angle=random()*6.28,d=r*(1.5+4*random()),w=r*(.09+random()*.38)
   mark(x+d*cos(angle),y+d*sin(angle),w*1.3,angle,w,true)
  }
 }
}
// Periodic fractal noise at distinct scales for staining and flaking.
export function wear(random,n) {
 const a=new Float32Array(n*n), b=new Float32Array(n*n)
 for(const [d,w] of [[128,.19],[64,.25],[32,.22],[16,.19],[8,.18],[4,.19],[2,.18],[1,.15]]){
  const g=n/d, v=Float32Array.from({length:g*g},()=>random()-.5)
  for(let iy=0;iy<n;iy++){
   const j=iy/d, j0=(j|0)*g,j1=(j0+g)%(g*g), dy=j-(j|0)
   for(let ix=0;ix<n;ix++){
    const i=ix/d,i0=i|0,i1=(i0+1)%g,dx=i-i0
    const h=((1-dx)*v[j0+i0]+dx*v[j0+i1])*(1-dy)+((1-dx)*v[j1+i0]+dx*v[j1+i1])*dy
    a[iy*n+ix]+=h*w
    if(d>16)b[iy*n+ix]+=h*w
   }
  }
 }
 const l=n*n,alb=new Uint8ClampedArray(4*l),normal=new Uint8ClampedArray(4*l),depth=new Float32Array(l)
 const orm=new Uint8ClampedArray(4*l)
 const pit=new Float32Array(l),shine=new Float32Array(l)
 scars(n,random,a,pit,shine)
 for(let i=0;i<l;i++){
  const x=((i%n)/n-.5)*span,y=Math.floor(i/n)/n*span-.05
  const t=a[i],low=b[i],high=t-low,r=random(),e=edge(x,y)
  // Let large chips travel along a chamfer, but leave intact stretches
  // between them. This avoids outlining every seam with a strip of rust.
  const grit=abs(high+.66*low)+e*clamp(.159+low*1.16)
  const tooth=clamp((grit-.205)*28)
  const strip=max(tooth,pit[i])
  const lip=max(shine[i],clamp(1-abs(grit-.203)*63)*.78)
  // Paired soot fans following the angled louvre banks, with wind-broken
  // outer edges. They are baked into a front-only area of the atlas.
  const u=abs(x)
  const gillHeight=y-1.855-.36*u
  const vx=clamp((u-.145+min(0,gillHeight)*.38)*9+high)
  const carbon=vx*clamp((.66-u)*10)*clamp(2.1-abs(gillHeight)*7.9+high*1.85+low*2.8)
  const dust=clamp((.85-y)*1.4)*clamp(.83+t*2.8)
  const wash=clamp(-low*3.45+.21+e*.37)
  const paint=235+high*51+low*48+(r-.5)*26-37*wash
  // Separate the burnished, worn lips and matte, oxidised cavities in
  // the occlusion / roughness / metallic channels. AO is baked per vertex.
  const abrasion=clamp(lip*.91+tooth*.51+clamp(.25+low*3)*e*.44)
  const inside=clamp(pit[i]*.92+carbon*.24)
  const val=(paint*(1-strip)+(72+60*r)*strip+lip*67)*(1-carbon*.49)
  const j=4*i
  alb[j]=val-dust*45;alb[j+1]=val-8*wash-dust*60;alb[j+2]=val-12*wash-dust*73+16*strip;alb[j+3]=255
  orm[j]=255
  orm[j+1]=206+low*105+high*95+inside*32-abrasion*71+dust*34
  orm[j+2]=225-wash*28+abrasion*51+high*49-42*inside-dust*52
  orm[j+3]=255
  // Height is measured in texels. Fractured paint and chatter come at
  // different scales, keeping the tiny grain off polished bevels.
  depth[i]=t*.62+high*.23-.68*tooth-1.52*pit[i]+lip*.38+r*.128
 }
 for(let i=0;i<l;i++){
  const x=(depth[(i+1)%l]-depth[(i+l-1)%l])*.72, y=(depth[(i+n)%l]-depth[(i+l-n)%l])*.72,d=127/Math.hypot(x,y,1)
  normal.set([128-x*d,128-y*d,128+d,255],i*4)
 }
 return [alb,normal,orm]
}
