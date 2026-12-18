// Loader for the self-contained, rigid-node GLBs exported by export_glb.py.
// Positions stay in glTF's right-handed Y-up system. All transforms are column-major.
export function loadModel(bytes) {
  const file = bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)
  const d = new DataView(file), len=d.getUint32(12,true), ptr=28+len
  if(d.getUint32(0,true)!==0x46546c67||d.getUint32(8,true)!==file.byteLength) throw Error('Invalid GLB')
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(file,20,len)))
  const width={VEC2:2,VEC3:3,VEC4:4,SCALAR:1}
  const read=id=>{
    const a=doc.accessors[id],v=doc.bufferViews[a.bufferView]
    const T=({5126:Float32Array,5125:Uint32Array,5123:Uint16Array})[a.componentType]
    return new T(file,ptr+(v.byteOffset||0)+(a.byteOffset||0),width[a.type]*a.count)
  }
  const n=doc.meshes.reduce((sum,m)=>sum+doc.accessors[m.primitives[0].attributes.POSITION].count,0)
  const vertices=new Float32Array(n*13), indices=[]
  const materials=doc.materials.map(m=>['Paint','Rubber','Alloy','Cyan','Brass','Glass'].indexOf(m.name))
  let start=0
  for(const node of doc.nodes[0].children) {
    const m=doc.meshes[doc.nodes[node].mesh]
    const ids=m.primitives[0].attributes, p=read(ids.POSITION), normal=read(ids.NORMAL), c=read(ids.COLOR_0), uv=read(ids.TEXCOORD_0)
    for(let i=0;i<p.length/3;i++){
      const o=(start+i)*13
      for(let k=0;k<3;k++){
        vertices[o+k]=p[i*3+k]
        vertices[o+3+k]=normal[i*3+k]
        const value=c[i*3+k]
        vertices[o+6+k]=value<=.0031308 ? value*12.92:1.055*Math.pow(value,1/2.4)-.055
      }
      vertices[o+9]=uv[2*i]; vertices[o+10]=1-uv[2*i+1]
      vertices[o+11]=node-1
    }
    for(const prim of m.primitives)for(const idx of read(prim.indices)){
      vertices[(idx+start)*13+12]=materials[prim.material]
      indices.push(idx+start)
    }
    start+=p.length/3
  }
  const nodes=doc.nodes.slice(1)
  if(nodes.length!==19||materials.includes(-1))throw Error('Unexpected rig')
  const clips=doc.animations.map(clip=>{
    const channels=clip.channels.map(ch=>{
      const s=clip.samplers[ch.sampler], path=ch.target.path
      return {times:read(s.input),values:read(s.output),part:ch.target.node-1,path,size:path==='rotation'?4:3}
    })
    return {name:clip.name,duration:channels[0].times.at(-1),channels}
  })
  return {vertices,indices:new Uint32Array(indices),clips,nodes}
}

export function newPose(model){
  return {parts:model.nodes.map(n=>({translation:[...n.translation],rotation:[...n.rotation],scale:[...n.scale]})),
    matrices:new Float32Array(model.nodes.length*16)}
}
export function sample(model,pose,clipIndex,phase,x=0,z=0,yaw=0,blend=1){
  const clip=model.clips[clipIndex], t=phase*clip.duration
  for (const ch of clip.channels){
    const {times,values,part,size,path}=ch
    // Uniform sampling, including a closing key. Static channels have two keys.
    const i=Math.max(0,Math.min(times.length-2,Math.floor(phase*(times.length-1))))
    let a=(t-times[i])/(times[i+1]-times[i]), b=1-a
    const row=pose.parts[part][path], o=i*size
    if(size===4){
      let dot=0
      for(let k=0;k<4;k++)dot+=values[o+k]*values[o+k+4]
      if(dot<.9995){
        const theta=Math.acos(Math.min(1,Math.abs(dot))), inv=1/Math.sin(theta)
        a=Math.sin(theta*a)*inv*(dot<0?-1:1); b=Math.sin(theta*b)*inv
      }
    }
    // During an automatic transition blend rotations in quaternion space,
    // preserving the rigid dimensions of each part.
    let amount=blend
    if(size===4&&blend<1){
      let d=0
      for(let k=0;k<size;k++)d+=row[k]*(b*values[o+k]+a*values[o+size+k])
      if(d<0)amount=-amount
    }
    for(let k=0;k<size;k++)row[k]=(1-blend)*row[k]+amount*(b*values[o+k]+a*values[o+size+k])
  }
  const c=Math.cos(yaw),s=Math.sin(yaw),out=pose.matrices
  for(let i=0;i<pose.parts.length;i++){
    const p=pose.parts[i], [u,v,w,r]=p.rotation, [sx,sy,sz]=p.scale,[tx,ty,tz]=p.translation
    const k=2/(u*u+v*v+w*w+r*r)
    const A=(1-k*(v*v+w*w))*sx,B=k*(u*v+w*r)*sx,C=k*(u*w-v*r)*sx
    const D=k*(u*v-w*r)*sy,E=(1-k*(u*u+w*w))*sy,F=k*(v*w+u*r)*sy
    const G=k*(u*w+v*r)*sz,H=k*(v*w-u*r)*sz,I=(1-k*(u*u+v*v))*sz
    const o=i*16
    out[o]=c*A+s*C;out[o+1]=B;out[o+2]=-s*A+c*C;out[o+3]=0
    out[o+4]=c*D+s*F;out[o+5]=E;out[o+6]=-s*D+c*F;out[o+7]=0
    out[o+8]=c*G+s*I;out[o+9]=H;out[o+10]=-s*G+c*I;out[o+11]=0
    out[o+12]=c*tx+s*tz+x;out[o+13]=ty;out[o+14]=-s*tx+c*tz+z;out[o+15]=1
  }
  return out
}
export const unit=a=>{const l=Math.hypot(...a)||1;return a.map(x=>x/l)}
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
export function camera(angle,elevation,center,width,height,shift,far) {
  const sa=Math.sin(angle),ca=Math.cos(angle),sy=Math.sin(elevation),cy=Math.cos(elevation)
  const right=[ca,0,-sa],up=[-sa*sy,cy,-ca*sy],eye=[sa*cy,sy,ca*cy]
  const basis=new Float32Array([...right,...up,...eye])
  const light=unit(right.map((r,i)=>-.52*r+.81*up[i]+.57*eye[i]))
  const lr=unit(cross([0,1,0],light)), lu=cross(light,lr)
  const projection=(r,u,v,w,h,d,dx,dy)=>new Float32Array([
    2*r[0]/w,2*u[0]/h,-v[0]/d,0,2*r[1]/w,2*u[1]/h,-v[1]/d,0,2*r[2]/w,2*u[2]/h,-v[2]/d,0,
    dx-2*dot(r,center)/w,dy-2*dot(u,center)/h,dot(v,center)/d,1])
  const bound=far?45:12.5
  return {right,up,eye,basis,center,width,height,shift,far,bound,
    matrix:projection(right,up,eye,width,height,bound,shift[0],shift[1]),
    sun:projection(lr,lu,light,bound,bound,bound,0,0)}
}
