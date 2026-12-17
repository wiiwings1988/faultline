import * as T from 'three'
// Original 03.3 Forge/makePad. Regenerate with import-structures.mjs.
'use strict'
const PI=Math.PI,TAU=Math.PI*2,{min,max,hypot,abs,sin,cos,pow,sqrt,floor,ceil,round}=Math
const clamp=(n,lo,hi)=>max(lo,min(n,hi)),mix=(a,b,t)=>a+(b-a)*t
const plus=(u,v)=>[u[0]+v[0],u[1]+v[1],u[2]+v[2]]
const sub=(u,v)=>[u[0]-v[0],u[1]-v[1],u[2]-v[2]]
const mul=(u,s)=>[u[0]*s,u[1]*s,u[2]*s]
const norm=u=>mul(u,1/(hypot(...u)||1))
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const dot=(u,v)=>u[0]*v[0]+u[1]*v[1]+u[2]*v[2]
const rng=seed=>()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296
const palette=new Map()
function rgb(c){
 if(typeof c!=='string')return c
 let a=palette.get(c)
 if(!a){
   let n=parseInt(c.slice(1),16)
   a=[(n>>16)/255,((n>>8)&255)/255,(n&255)/255];palette.set(c,a)
 }
 return a
}
function rotateLocal(yaw=0,pitch=0,roll=0){
 const a=cos(yaw),b=sin(yaw),c=cos(pitch),d=sin(pitch),e=cos(roll),f=sin(roll)
 return ([x,y,z])=>{
  const X=e*x-f*y,Y=f*x+e*y,Z=Y*d+z*c
  return [X*a+Z*b,Y*c-z*d,Z*a-X*b]
 }
}
class Forge{
 constructor(){this.vertices=[];this.indices=[];this.part=0}
 push(v,n,c,mat=0){
   const i=this.vertices.length/11,q=rgb(c.neutral??c)
   if(c.mark)mat+=16*c.mark
   this.vertices.push(v[0],v[1],v[2],n[0],n[1],n[2],q[0],q[1],q[2],mat,this.part)
   return i
 }
 face(v,c,mat=0,N=null){
  const n=N||norm(cross(sub(v[1],v[0]),sub(v[2],v[0])))
  const i=this.vertices.length/11,many=typeof c[0]==='string'&&typeof c!=='string'||Array.isArray(c[0])
  for(let j=0;j<v.length;j++)this.push(v[j],n,many?c[j]:c,mat)
  for(let j=1;j<v.length-1;j++)this.indices.push(i,i+j,i+j+1)
 }
 tri(a,b,c,color,mat=0){this.face([a,b,c],color,mat)}
 box(x,y,z,w,h,d,color,bevel=0,mat=0,yaw=0,pitch=0,roll=0){
  const b=min(bevel,.48*min(w,h,d)),ext=[w/2,h/2,d/2],rot=rotateLocal(yaw,pitch,roll),o=[x,y,z]
  const emit=(a,n)=>this.face(a.map(v=>plus(o,rot(v))),color,mat,rot(norm(n)))
  const v=(i,a,j,k)=>{
    const p=[];p[i]=a*ext[i];p[(i+1)%3]=j*(ext[(i+1)%3]-b);p[(i+2)%3]=k*(ext[(i+2)%3]-b);return p
  }
  for(let i=0;i<3;i++)for(let s of [-1,1]){
   const n=[0,0,0];n[i]=s
   emit([v(i,s,-1,-1),v(i,s,1,-1),v(i,s,1,1),v(i,s,-1,1)],n)
   if(b>.001)for(let r of [-1,1]){
     const j=(i+1)%3,f=n.slice();f[j]=r
     emit([v(i,s,r,-1),v(i,s,r,1),v(j,r,1,s),v(j,r,-1,s)],f)
   }
  }
  if(b>.001)for(let s of [-1,1])for(let r of [-1,1])for(let u of [-1,1])emit([v(0,s,r,u),v(1,r,u,s),v(2,u,s,r)],[s,r,u])
 }
 frustum(a,b,r0,r1,sides,c,m,u,v){
   const d=norm(sub(b,a)),p=[],q=[]
   for(let i=0;i<sides;i++){
     const w=plus(mul(u,cos(TAU*i/sides)),mul(v,sin(TAU*i/sides)))
     p.push(plus(a,mul(w,r0)));q.push(plus(b,mul(w,r1)))
   }
   if(r1>0)this.face(q,c,m,d)
   if(r0>0)this.face(p,c,m,mul(d,-1))
   for(let i=0;i<sides;i++){
     const j=(i+1)%sides
     const P=p[i],Q=p[j],U=q[i],V=q[j]
     const n=norm(cross(sub(U,P),sub(r0>0?Q:V,r0>0?P:U)))
     const radial=sub(plus(plus(U,V),plus(P,Q)),mul(plus(a,b),2))
     this.face([P,Q,V,U],c,m,dot(n,radial)<0?mul(n,-1):n)
   }
 }
 cyl(x,y,z,rt,rb,h,sides,c,mat=0,yaw=0,pitch=0,roll=0){
   const r=rotateLocal(yaw,pitch,roll),o=[x,y,z],v=r([0,h/2,0])
   this.frustum(sub(o,v),plus(o,v),rb,rt,sides,c,mat,r([1,0,0]),r([0,0,1]))
 }
 rod(a,b,r,c,m=0,sides=8){
   const d=norm(sub(b,a)),u=norm(cross(d,abs(d[1])>.92?[1,0,0]:[0,1,0]))
   this.frustum(a,b,r,r,sides,c,m,u,cross(d,u))
 }
}
function modelMatrix(tx=0,ty=0,tz=0,angle=0,scale=1){
 const c=scale*cos(angle),s=scale*sin(angle)
 return new Float32Array([c,0,s,0,0,scale,0,0,-s,0,c,0,tx,ty,tz,1])
}
const ident=modelMatrix()
function rotateLeg(a,z){
 const c=cos(a),s=sin(a)
 return [c,s,0,0,-s,c,0,0,0,0,1,0,12*s,12*(1-c),0,1]
}

function makePad(){
 const b=new Forge(),rnd=rng(69),o=[333,0,25],c='#474f5a'
 const pt=(r,a,y)=>[o[0]+r*cos(a),y,o[2]+r*sin(a)*.91]
 function strip(r,w,a,e,y,t,m=0){
  const p=pt(r,a,y),q=pt(r,e,y),s=pt(r+w,e,y),v=pt(r+w,a,y)
  b.face([p,q,s,v],t,m,[0,1,0])
 }
 for(let j=0;j<32;j++){
  const a=TAU*j/32,e=a+TAU/32
  strip(43,94,a+.001,e-.002,.11,'#262e39',1)
  strip(56,74,a+.003,e-.003,.24,j%3?c:'#545c64')
  strip(130,5.7,a+.012,e-.012,.34,'#687078')
  strip(126,.9,a+.003,e-.003,.32,'#a3977a')
  if(j%2)strip(131,2,a+.04,e-.04,.47,'#dda44f',3)
  if(j%4===1){
   for(let n=0;n<4;n++)strip(113,11,a+.014+n*.042,a+.032+n*.042,.4,'#be8842')
  }
  if(j%4===3){
   for(let n=0;n<7;n++)strip(114,9,a+.015+n*.026,a+.032+n*.026,.42,'#141e27',1)
  }
 }
 for(let s of [-1,1]){
   for(let j=0;j<5;j++){
    const x=333+s*(7+j*13)
    b.box(x,.36,143,12.6,.77,41,'#525961',.22)
    b.box(x,.79,149,10,.15,2.4,'#aa9b75')
   }
   for(let j=0;j<3;j++)b.box(333+s*72,1.06,130+j*16,6,2,12,'#252628',.6)
 }
 return b
}

function forgeGeometry(b,origin=[0,0,0]){
 const p=[],n=[],c=[];
 for(let i=0;i<b.vertices.length;i+=11){
  p.push(b.vertices[i]-origin[0],b.vertices[i+1]-origin[1],b.vertices[i+2]-origin[2]);
  n.push(...b.vertices.slice(i+3,i+6));
  const color=new T.Color().setRGB(...b.vertices.slice(i+6,i+9),T.SRGBColorSpace);c.push(color.r,color.g,color.b);
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('normal',new T.Float32BufferAttribute(n,3));g.setAttribute('color',new T.Float32BufferAttribute(c,3));g.setIndex(b.indices);g.computeBoundingSphere();return g;
}
export function landingPadGeometry(){return forgeGeometry(makePad(),[333,.10,25])}
export function bridgeDeckGeometry(width,depth){
 const b=new Forge(),r=rng(8263),nx=Math.ceil(width/47),nz=4,dx=width/nx,dz=depth/nz;
 // Rolled modules, bevelled load-bearing edges, recessed joints and bolt heads.
 for(let x=0;x<nx;x++)for(let z=0;z<nz;z++){
  const X=-width/2+(x+.5)*dx,Z=-depth/2+(z+.5)*dz;
  b.box(X,-2.5,Z,dx-.65,5,dz-.55,['#485563','#515c68','#434f5a'][floor(r()*3)],.68,0);
  for(const a of [-1,1])for(const d of [-1,1])b.cyl(X+a*(dx*.5-3.1),-.02,Z+d*(dz*.5-3.2),.72,.88,.35,6,'#8a8a7d',2);
  if(z===0||z===nz-1){
   b.box(X,.12,Z+(z===0?-1:1)*(dz*.5-5),dx*.68,.22,1.8,x%3===0?'#b28b46':'#8f783e',.09);
   for(let j=0;j<4;j++)b.box(X+dx*.37+j*.63,-.03,Z, .34,.19,16,'#17232b',.05);
  }
 }
 for(const z of [-depth/2,depth/2]){
  b.box(0,-4,z,width,10,5,'#25323f',.8,2);
  for(let x=-width/2+23;x<width/2;x+=47)b.box(x,-1,z,5,4,9,'#756b4e',.5);
 }
 b.box(0,-2,0,width-5,2,1.2,'#1c2834',.3);
 return forgeGeometry(b);
}
