// Original hard-surface parts, in character bind coordinates. All joints are
// referenced by socket name. No reference mesh, texture or animation input.
import * as T from 'three'
import {humanCrest} from '../../../../src/presentation/human-crest.mjs'

const V=(x,y,z)=>new T.Vector3(x,y,z)
const up=V(0,1,0)
const palette={
  plate:[0xc0b6a7,.56,.63,0,1], light:[0xded6c8,.48,.60,0,.75],
  steel:[0x78777a,.49,.77,0,.62], edge:[0xc9c6ba,.39,.85,0,.46],
  joint:[0x4c494a,.62,.56,0,.48], rubber:[0x2d2d33,.74,.15,0,.33],
  brass:[0xcf9551,.39,.85,0,.41], slot:[0x18181d,.81,.13,0,.1],
  bolt:[0x68615a,.42,.88,0,.28], team:[0xffffff,.48,.53,1,.90],
  navy:[0xbabcc4,.56,.59,1,.71], amber:[0xffb32a,.23,.63,2,.03],
  stripe:[0xefa833,.57,.41,0,.65], decal:[0xf5efdf,.61,.37,0,.50],
}
// Convex planar facets. Split normals across the bevels and project UVs
// by the dominant face so a flat panel doesn't pinch at the mitres.
function faces(polys) {
  const pos=[],idx=[]
  for(const poly of polys){
    const base=pos.length/3
    for(const p of poly)pos.push(...p)
    for(let i=1;i+1<poly.length;i++)idx.push(base,base+i,base+i+1)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

function mitred([width,height,depth],chamfer){
  const d=[width/2,height/2,depth/2], f=[]
  const b=Math.min(chamfer,.87*Math.min(...d))
  if(b<=0)return new T.BoxGeometry(width,height,depth)
  for(let i=0;i<3;i++){
    const j=(i+1)%3,k=(i+2)%3
    const at=(x,y,z)=>{
      const a=[]
      a[i]=x;a[j]=y;a[k]=z
      return a
    }
    for(const a of [-1,1]){
      const quad=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([y,z])=>at(a*d[i],y*(d[j]-b),z*(d[k]-b)))
      f.push(a>0?quad:quad.reverse())
      for(const t of [-1,1]){
        const E=d[k]-b
        const edge=[at(a*d[i],t*(d[j]-b),-E),at(a*(d[i]-b),t*d[j],-E),
          at(a*(d[i]-b),t*d[j],E),at(a*d[i],t*(d[j]-b),E)]
        f.push(a*t>0?edge:edge.reverse())
      }
    }
  }
  for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]){
    const tri=d.map((_,i)=>[x,y,z].map((t,j)=>t*(d[j]-(i===j?0:b))))
    f.push(x*y*z>0?tri:tri.reverse())
  }
  return faces(f)
}

function sections(stations){
  // +Y extrusion. Looking down, the cap loop winds toward +Y.
  const bands=stations.map(([y,x,z,w,d,c])=>{
    const a=w/2,b=d/2,k=Math.min(c,a*.98,b*.98)
    return [[-a+k,b],[a-k,b],[a,b-k],[a,-b+k],[a-k,-b],[-a+k,-b],[-a,-b+k],[-a,b-k]]
      .map(([dx,dz])=>[x+dx,y,z+dz])
  })
  const f=[bands[0].slice().reverse(),bands.at(-1)]
  for(let i=1;i<bands.length;i++){
    const low=bands[i-1],high=bands[i]
    for(let j=0;j<8;j++){
      const k=(j+1)%8
      f.push([low[j],low[k],high[k],high[j]])
    }
  }
  return faces(f)
}

export class Foundry {
  parts=[]
  frame=new T.Matrix4()
  local(p,angles,fn){
    const saved=this.frame
    this.frame=saved.clone().multiply(new T.Matrix4().makeRotationFromEuler(new T.Euler(...angles)).setPosition(...p))
    try{fn()}finally{this.frame=saved}
  }
  add(bone,paint,g){
    if(!palette[paint])throw Error('Missing finish '+paint)
    g.applyMatrix4(this.frame)
    this.parts.push({bone,paint,g})
  }
  box(bone,paint,pos,size,bevel=.01,rot=[0,0,0]){
    const g=mitred(size,bevel)
    g.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(...rot))).translate(...pos)
    this.add(bone,paint,g)
  }
  loft(bone,paint,rings){this.add(bone,paint,sections(rings))}
  tube(bone,paint,p,q,r0,r1=r0,n=10){
    const a=V(...p),b=V(...q),axis=b.clone().sub(a)
    const g=new T.CylinderGeometry(r1,r0,axis.length(),n)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,axis.normalize())).translate(...a.lerp(b,.5).toArray())
    this.add(bone,paint,g)
  }
  ball(bone,paint,pos,r,sides=10){
    this.add(bone,paint,new T.SphereGeometry(1,sides,Math.ceil(sides/2)).scale(...r).translate(...pos))
  }
  crest(bone,pos,scale,rotation=[0,0,0]){
    this.local(pos,rotation,()=>{
      for(const outline of humanCrest.plates){
        const shape=new T.Shape(outline.map(([x,y])=>new T.Vector2(x*scale,y*scale)))
        this.add(bone,'decal',new T.ShapeGeometry(shape))
      }
    })
  }
  finish(ambient){
    const names=[],position=[],normal=[],colors=[],coat=[],rig=[],uv=[],indices=[]
    const slot=name=>names.indexOf(name)<0?names.push(name)-1:names.indexOf(name)
    for(const {bone,paint,g} of this.parts){
      const base=position.length/3,attr=g.attributes
      const [swatch,r,m,zone,relief]=palette[paint],tint=new T.Color(swatch)
      const p=V(),n=V()
      for(let i=0;i<attr.position.count;i++){
        p.fromBufferAttribute(attr.position,i)
        n.fromBufferAttribute(attr.normal,i).normalize()
        const [a,b,w]=typeof bone==='function'?bone(p,i):[bone,bone,0]
        rig.push(slot(a),slot(b),w)
        normal.push(...n.toArray());position.push(...p.toArray())
        const ax=Math.abs(n.x),ay=Math.abs(n.y),az=Math.abs(n.z)
        const coords=ay>ax&&ay>az?[p.x,-p.z]:ax>az?[-p.z,p.y]:[p.x,p.y]
        uv.push(coords[0]*1.63+.5,coords[1]*1.63)
        // Older suits use the original waist/underside approximation.
        const occlusion=ambient?.[base+i]??(1-.16*Math.max(0,-n.y)-.11*Math.max(0,1-Math.abs(p.y-.617)/.09))
        colors.push(...tint.toArray().map(x=>x*occlusion))
        coat.push(r,m,zone,relief)
      }
      if(g.index)for(const i of g.index.array)indices.push(base+i)
      else for(let i=0;i<attr.position.count;i++)indices.push(base+i)
    }
    return {position,normal,colors,coat,rig,uv,indices,names}
  }
}
