import * as T from 'three'
import {wear,span} from './wear.mjs'
const sat=t=>Math.max(0,Math.min(1,t))
function rng(s){return ()=>((s=(Math.imul(1664525,s)+1013904223)>>>0) / 4294967296)}
function chipped(random,n){
 const [alb,normal,orm]=wear(random,n)
 function tex(a,col){
  const data=new T.DataTexture(new Uint8Array(a.buffer),n,n)
  if(col)data.colorSpace=T.SRGBColorSpace
  data.wrapS=data.wrapT=T.RepeatWrapping
  data.minFilter=T.LinearMipmapLinearFilter;data.magFilter=T.LinearFilter
  data.generateMipmaps=true;data.anisotropy=4;data.needsUpdate=true;return data
 }
 return [tex(alb,true),tex(normal,false),tex(orm,false)]
}
let cache
export function materials(){
 const [map,normalMap,packed]=cache??=chipped(rng(5091),1024)
 const m={}
 for(const [name,v,metal,rough,bump] of [
  ['ivory',0xd3c1a5,.46,.518,1.1],['pale',0xffebce,.31,.56,.62],['team',0x4763c7,.43,.47,.92],
  ['steel',0xb2a99a,.93,.401,.52],['tile',0x555965,.83,.494,.75],['dark',0x545961,.86,.448,.77],
  ['black',0x272b30,.47,.69,.32],['bronze',0xb08053,.84,.431,.66],['badge',0xd4c6ad,.96,.35,.28],
  ['gold',0xffdfa2,.96,.335,.21],['brass',0xe6ad59,.94,.431,.37],['oxidised',0x79431d,.805,.49,.52],
  ['cast',0x727b86,.952,.468,1.25],['edge',0xd4d5d3,.951,.325,.46],['recess',0x1a1b20,.38,.73,.46]
 ]){
  m[name]=new T.MeshStandardMaterial({name,color:v,metalness:metal,roughness:rough,map,metalnessMap:packed,roughnessMap:packed,normalMap,normalScale:new T.Vector2(bump,bump),vertexColors:true,side:T.DoubleSide})
 }
 m.eyes=new T.MeshStandardMaterial({name:'Eyes',color:0xff5700,emissive:0xff3900,emissiveIntensity:2.78,side:T.DoubleSide})
 m.lamp=new T.MeshStandardMaterial({name:'Player • heat',color:0x2767ff,emissive:0x0842ff,emissiveIntensity:3,side:T.DoubleSide})
 return m
}
// Approximate accessibility from directions on a Fibonacci sphere. Computed
// once in bind pose. This bakes contact dirt into vertex color in the GLB too.
export function accessibility(list) {
 const q=336,n=list.reduce((a,b)=>a+b.geo.attributes.position.count,0)
 const X=new Float32Array(n),Y=new Float32Array(n),Z=new Float32Array(n),sum=new Float32Array(n),total=new Float32Array(n)
 const map=new Float32Array(q*q),E=new T.Vector3(),v=new T.Vector3(),N=new T.Vector3()
 let cur=0
 for(const rec of list){rec.offset=cur;cur+=rec.geo.attributes.position.count}
 const samples=28
 for(let k=0;k<samples;k++){
  const h=(k+.5)/samples*2-1, r=Math.sqrt(1-h*h)
  const w=new T.Vector3(r*Math.cos(k*2.4),h,r*Math.sin(k*2.4)),u=new T.Vector3(-w.z,0,w.x).normalize(),b=new T.Vector3().crossVectors(w,u)
  map.fill(-8)
  for(const {geo,offset,rest} of list){
   const at=geo.attributes.position
   for(let i=0;i<at.count;i++){
    const j=i+offset
    v.fromBufferAttribute(at,i).applyMatrix4(rest);v.y-=1.58
    X[j]=q*.5+v.dot(u)*71;Y[j]=q*.5+v.dot(b)*71;Z[j]=v.dot(w)
   }
   const id=geo.index?.array,len=id?id.length:at.count
   for(let i=0;i<len;i+=3){
    const a=offset+(id?id[i]:i),c=offset+(id?id[i+1]:i+1),d=offset+(id?id[i+2]:i+2)
    const x=X[a],y=Y[a],z=Z[a],ux=X[c]-x,uy=Y[c]-y,vx=X[d]-x,vy=Y[d]-y
    const det=ux*vy-vx*uy
    if(Math.abs(det)<.03)continue
    const x0=Math.ceil(Math.min(x,X[c],X[d])),x1=Math.max(x,X[c],X[d]),y0=Math.ceil(Math.min(y,Y[c],Y[d])),y1=Math.max(y,Y[c],Y[d])
    for(let iy=y0;iy<=y1;iy++)for(let ix=x0;ix<=x1;ix++){
     const s=((ix-x)*vy-(iy-y)*vx)/det,t=(ux*(iy-y)-uy*(ix-x))/det
     if(s>=0&&t>=0&&s+t<=1){
      const j=iy*q+ix,f=z+s*(Z[c]-z)+t*(Z[d]-z)
      map[j]=Math.max(map[j],f)
     }
    }
   }
  }
  for(const {geo,offset,rest} of list){
   const at=geo.attributes.normal,transform=new T.Matrix3().getNormalMatrix(rest)
   for(let i=0;i<at.count;i++){
    const j=i+offset,e=N.fromBufferAttribute(at,i).applyNormalMatrix(transform).dot(w)
    if(e<.09)continue
    const dep=map[Math.round(Y[j])*q+Math.round(X[j])]-Z[j]
    total[j]+=e
    if(dep>.011)sum[j]+=e*(.61+.39*sat(1-dep*1.65))*sat((dep-.011)*87)
   }
  }
 }
 for(let i=0;i<n;i++)sum[i]=Math.pow(1-.885*sum[i]/(total[i]||1),1.72)
 return sum
}
// Batches never cross a moving joint. Project each triangle on its strongest
// rest-pose plane so UV density stays even after the elbow bends.
export function finish(root,bones,ao=true){
 root.updateMatrixWorld(true)
 const list=[]
 root.traverse(o=>{
  if(!o.isMesh||o.name.startsWith('Flex_'))return
  let base=o.parent
  while(base!==root&&!bones.includes(base))base=base.parent
  const geo=o.geometry.clone()
  geo.applyMatrix4(base.matrixWorld.clone().invert().multiply(o.matrixWorld))
  list.push({base,geo,rest:base.matrixWorld.clone(),obj:o,mat:o.material})
 })
 const light=ao?accessibility(list):null
 const batches=new Map(),v=new T.Vector3(),norm=new T.Vector3(),p=new T.Vector3(),d=new T.Vector3()
 for(const {base,geo,obj,mat,offset,rest} of list){
  const key=base.id+'-'+mat.id
  if(!batches.has(key))batches.set(key,{base,mat,P:[],N:[],U:[],C:[],I:[]})
  const {P,N,U,C,I}=batches.get(key)
  const A=geo.attributes.position,B=geo.attributes.normal,idx=geo.index?.array,len=idx?idx.length:A.count,table=new Map()
  for(let i=0;i<len;i+=3){
   const a=idx?idx[i]:i,b=idx?idx[i+1]:i+1,c=idx?idx[i+2]:i+2
   const pt=i=>v.fromBufferAttribute(A,i).applyMatrix4(rest)
   p.copy(pt(a));d.copy(pt(b)).sub(p);norm.copy(pt(c)).sub(p).cross(d)
   if(norm.lengthSq()<1e-19)continue
   const xx=Math.abs(norm.x),yy=Math.abs(norm.y),zz=Math.abs(norm.z)
   const f=xx>yy&&xx>zz?0:yy>zz?1:norm.z>0?3:2
   for(const vi of [a,b,c]){
    const key=vi*4+(geo.userData.shoulderUV?0:f)
    if(!table.has(key)){
     table.set(key,P.length/3);P.push(A.getX(vi),A.getY(vi),A.getZ(vi))
     norm.fromBufferAttribute(B,vi).normalize()
     if(norm.lengthSq()<.1)norm.set(0,1,0)
     N.push(norm.x,norm.y,norm.z)
     pt(vi)
     const ambient=light?light[vi+offset]:1
     const h=ambient*(.76+.24*ambient)*(.61+.39*sat(v.y*4))
     C.push(h*(.93+.07*ambient),h,h*(1.07-.07*ambient))
     // Top and bottom surfaces occupy a quiet strip above both shoulder
     // crowns. Rear projections shift horizontally, clear of the chest soot.
     if(geo.userData.shoulderUV) U.push(geo.attributes.uv.getX(vi),geo.attributes.uv.getY(vi))
     else if(f===1)U.push(1+v.x*.14,.882+v.z*.09)
     else if(f===0)U.push(1+v.z/span,(v.y+.05)/span)
     else if(f===3&&base!==root)U.push(1+.67*v.x/span,(v.y+.05)/span)
     else U.push(.5+(f===3?-v.x+.06:v.x)/span,(v.y+.05)/span)
    }
    I.push(table.get(key))
   }
  }
  obj.removeFromParent();obj.geometry.dispose();geo.dispose()
 }
 for(const {base,mat,P,N,U,C,I} of batches.values()){
  const g=new T.BufferGeometry()
  for(const [k,a,size] of [['position',P,3],['normal',N,3],['uv',U,2],['color',C,3]])g.setAttribute(k,new T.Float32BufferAttribute(a,size))
  g.setIndex(I)
  const ob=new T.Mesh(g,mat);ob.castShadow=ob.receiveShadow=true
  ob.name=base.name+'_'+mat.name;base.add(ob)
 }
 root.traverse(o=>{
  if(!o.name.startsWith('Flex_'))return
  const a=o.geometry.attributes.position, col=new Float32Array(a.count*3)
  for(let i=0;i<a.count;i++){const t=1-.74*sat((Math.abs(a.getY(i))-.31)*5);col.set([t,t,t],i*3)}
  o.geometry.setAttribute('color',new T.BufferAttribute(col,3))
 })
}
