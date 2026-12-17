import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
const tau=Math.PI*2
export const spow=(x,p)=>Math.sign(x)*Math.pow(Math.abs(x),p)
export function group(parent,name='',x=0,y=0,z=0){
 const g=new T.Group(); g.name=name;g.position.set(x,y,z);parent?.add(g);return g
}
export function mesh(parent,geometry,material,name=''){
 const m=new T.Mesh(geometry,material);m.name=name;m.castShadow=m.receiveShadow=true;parent?.add(m);return m
}
export function surface(n,h,fn,reverse=false,closed=false){
 const pts=[],uv=[],idx=[]
 for(let j=0;j<=h;j++)for(let i=0;i<=n;i++){
  const u=i/n,v=j/h;pts.push(...fn(u,v,i,j));uv.push(u,v)
  if(i&&j){
   const c=j*(n+1)+i,b=c-n-1,a=b-1,d=c-1
   if(reverse)idx.push(a,d,b,b,d,c);else idx.push(a,b,d,b,c,d)
  }
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(pts,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 g.setIndex(idx);g.computeVertexNormals()
 if(closed){
  const norm=g.attributes.normal
  for(let j=0;j<=h;j++){
   const a=j*(n+1),b=a+n
   const v=new T.Vector3().fromBufferAttribute(norm,a).add(new T.Vector3().fromBufferAttribute(norm,b)).normalize()
   norm.setXYZ(a,v.x,v.y,v.z);norm.setXYZ(b,v.x,v.y,v.z)
  }
 }
 return g
}
export function loft(parent,mat,rows,n=32,power=2,name=''){
 const side=([y,rx,rz,cx=0,cz=0,p=power],u)=>[cx+rx*spow(Math.sin(tau*u),2/p),y,cz+rz*spow(Math.cos(tau*u),2/p)]
 const g=surface(n,rows.length-1,(u,v,i,j)=>side(rows[j],u),false,true)
 const verts=Array.from(g.attributes.position.array),normals=Array.from(g.attributes.normal.array),uv=Array.from(g.attributes.uv.array),ix=Array.from(g.index.array)
 for(const end of [0,1]){
  const row=rows[end?rows.length-1:0],k=verts.length/3
  for(let i=0;i<n;i++){
   const a=side(row,i/n);verts.push(...a);normals.push(0,end?1:-1,0);uv.push(.5+Math.sin(tau*i/n)*.5,.5+Math.cos(tau*i/n)*.5)
   if(i>=2)ix.push(k,k+i-(end?1:0),k+i-(end?0:1))
  }
 }
 g.setIndex(ix)
 for(const [nm,a,k] of [['position',verts,3],['normal',normals,3],['uv',uv,2]])g.setAttribute(nm,new T.Float32BufferAttribute(a,k))
 return mesh(parent,g,mat,name)
}
function put(obj,p){obj.position.fromArray(p);return obj}
export function box(parent,mat,p,[w,h,d],r=.01,s=2){
 return put(mesh(parent,r?new RoundedBoxGeometry(w,h,d,s,Math.min(r,w/2,h/2,d/2)):new T.BoxGeometry(w,h,d),mat),p)
}
export function ball(parent,mat,p,[rx,ry,rz],n=24){
 const o=put(mesh(parent,new T.SphereGeometry(1,n,Math.max(6,Math.ceil(n*.6))),mat),p)
 o.scale.set(rx,ry,rz);return o
}
export function cyl(parent,mat,p,r,h,n=24,rTop=r){return put(mesh(parent,new T.CylinderGeometry(rTop,r,h,n),mat),p)}
export function rod(parent,mat,a,b,r,n=16,rEnd=r){
 const A=new T.Vector3(...a), B=new T.Vector3(...b),v=B.clone().sub(A)
 const o=cyl(parent,mat,A.lerp(B,.5).toArray(),r,v.length(),n,rEnd)
 o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());return o
}
export function ring(parent,mat,p,r,t,n=32,k=8){
 const o=put(mesh(parent,new T.TorusGeometry(r,t,k,n),mat),p);o.geometry.rotateX(-Math.PI/2);return o
}
export function pipe(parent,mat,a,r,n=24,k=8){
 return mesh(parent,new T.TubeGeometry(new T.CatmullRomCurve3(a.map(p=>new T.Vector3(...p))),n,r,k,false),mat)
}
export function plate(parent,mat,a,z,d,r=.005){
 const shape=new T.Shape(a.map(p=>new T.Vector2(...p)))
 shape.closePath()
 const R=Math.min(r,d*.46)
 const g=new T.ExtrudeGeometry(shape,{depth:d-2*R,bevelEnabled:R>0,bevelSegments:2,bevelThickness:R,bevelSize:R,curveSegments:1,steps:1})
 g.translate(0,0,z+R)
 return mesh(parent,g,mat)
}
