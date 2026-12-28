// Inspect a field mesh without creating a renderer. Anchors refer to original
// GLB node, primitive and triangle indices, not Three's sanitized display names.
import {readFileSync} from 'node:fs'
import {gunzipSync,inflateSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {createCanvas,loadImage} from '@napi-rs/canvas'

const round = n => Number(n.toFixed(6))
const ascii = (b,i,n) => b.toString('latin1',i,i+n).split('\0')[0]
export const digest = b => createHash('sha256').update(b).digest('hex')
export const rules = {
  minLinearPeak:.12, minSamples:4, minCoverage:.002, maxSpread:.13, minShare:.65,
}

// WC3 particle emitters are stripped from converted GLBs. Preserve original
// object IDs for manual work, never equate them with a mounted glTF node.
export function readMdx(file) {
  if(!file)return null
  const b=readFileSync(file)
  if(ascii(b,0,4)!=='MDLX')throw Error('Invalid MDX')
  const emitters=[],sequences=[],bones=new Map()
  let pivots
  for(let pos=4;pos<b.length;){
    const tag=ascii(b,pos,4), length=b.readUInt32LE(pos+4)
    const from=pos+8, end=from+length
    if(end>b.length)throw Error('Truncated MDX section '+tag)
    pos=end
    if(tag==='PIVT')pivots=b.subarray(from,end)
    if(tag==='SEQS')for(let i=from;i+132<=end;i+=132){
      sequences.push({clip:ascii(b,i,80),start:b.readUInt32LE(i+80),end:b.readUInt32LE(i+84)})
    }
    if(['BONE','HELP','ATCH'].includes(tag)){
      for(let i=from;i<end;){
        const node=i+(tag==='ATCH'?4:0)
        const step=b.readUInt32LE(i)+(tag==='BONE'?8:0)
        if(step<96||i+step>end)throw Error('Invalid joint '+tag)
        bones.set(b.readInt32LE(node+84),ascii(b,node+4,80))
        i+=step
      }
    }
    if(!['CORN','LITE','PRE2','PREM','RIBB'].includes(tag))continue
    for(let i=from;i<end;){
      const n=b.readUInt32LE(i)
      if(n<100||i+n>end)throw Error('Invalid MDX emitter '+tag)
      const block=b.subarray(i,i+n)
      const name=ascii(block,8,80),id=block.readInt32LE(88),parent=block.readInt32LE(92)
      const particle=block.toString('latin1').match(/[a-z0-9_.-]+\.pkfx/i)?.[0]
      const keys=[]
      const start=block.indexOf('KPPV')
      if(start>=0 && start+16<=n){
        const count=block.readUInt32LE(start+4),mode=block.readUInt32LE(start+8)
        const stride=mode>1?16:8
        if(start+16+count*stride>n)throw Error('Truncated KPPV')
        for(let j=0;j<count;j++){
          const p=start+16+j*stride
          keys.push([block.readUInt32LE(p),round(block.readFloatLE(p+4))])
        }
      }
      emitters.push({tag,name,id,parent,particle,keys})
      i+=n
    }
  }
  const hierarchy=[...bones.keys()].sort((a,b)=>a-b)
  for(const e of emitters){
    if(e.id>=0 && (e.id+1)*12<=pivots?.length)e.pivot=[0,4,8].map(i=>round(pivots.readFloatLE(e.id*12+i)))
    if(e.parent>=0&&bones.has(e.parent)&&12*(e.parent+1)<=pivots?.length){
      e.parentJoint=hierarchy.indexOf(e.parent)
      e.parentName=bones.get(e.parent)
      e.parentPivot=[0,4,8].map(i=>round(pivots.readFloatLE(e.parent*12+i)))
    }
    // A positive key inside this sequence is a hint, not proof of visibility.
    e.positiveClips=sequences.filter(s=>e.keys.some(([t,v])=>s.start<=t&&t<=s.end&&v>0)).map(s=>s.clip)
    delete e.keys
  }
  return {emitters,sha256:digest(b)}
}

const types={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array}
function accessor(g,bin,id) {
  const a=g.accessors[id],v=g.bufferViews[a.bufferView],Type=types[a.componentType]
  const dim={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type]
  if(!v||!Type||!dim||a.sparse||v.buffer!==0)throw Error('Unsupported field accessor '+id)
  const step=Type.BYTES_PER_ELEMENT, stride=v.byteStride?v.byteStride/step:dim
  const offset=(v.byteOffset??0)+(a.byteOffset??0), count=(a.count-1)*stride+dim
  if(offset+count*step>bin.length||count*step+(a.byteOffset??0)>v.byteLength)throw Error('Invalid GLB accessor bounds')
  const data=new Type(bin.buffer,bin.byteOffset+offset,count)
  const div=a.normalized?({5120:127,5121:255,5122:32767,5123:65535}[a.componentType]??1):1
  return (i,c=0)=>data[i*stride+c]/div
}

async function pixels(g,bin,idx) {
  const tex=g.textures[idx], src=g.images[tex.source??tex.extensions?.EXT_texture_webp?.source]
  const view=g.bufferViews[src.bufferView]
  let bytes
  if(view)bytes=bin.subarray(view.byteOffset??0,(view.byteOffset??0)+view.byteLength)
  else if(/^data:image\/[\w.+-]+;base64,/i.test(src.uri))bytes=Buffer.from(src.uri.split(',')[1],'base64')
  else throw Error('Unsupported external texture '+idx)
  const img=await loadImage(bytes)
  const w=Math.min(512,img.width),h=Math.min(512,img.height)
  const ctx=createCanvas(w,h).getContext('2d')
  ctx.drawImage(img,0,0,w,h)
  const data=ctx.getImageData(0,0,w,h).data
  const sampler=g.samplers?.[tex.sampler]
  function coord(u,n,mode){
    const f=mode===33071?Math.max(0,Math.min(1,u)):
      mode===33648?Math.abs((u+1-2*Math.floor((u+1)/2))-1):u-Math.floor(u)
    return Math.min(n-1,Math.floor(f*n))
  }
  return {data,offset:(u,v)=>4*(coord(v,h,sampler?.wrapT)*w+coord(u,w,sampler?.wrapS))}
}

const linear=Array.from({length:256},(_,i)=>i<=10?i/3294.6:((i/255+.055)/1.055)**2.4)
const tint=rgb=>'#'+rgb.map(v=>Math.round(255*(Math.max(0,v)/Math.max(...rgb,1e-8))**(1/2.2)).toString(16).padStart(2,'0')).join('')
const pattern=/WeldTip|DrillTip|^R\d+_(Thorax|Sole|Pistol|Cartridge)|R4_Barrel_|Live_Bone_Foot_[LR]$|ref[ _]|[ _]ref\b|socket|attach|muzzle|glow|light|crystal|reactor|jet|exhaust|thruster|flame|lamp|torch|plasma|emitter|ember|nozzle|engine|fire|orb\b|lantern|powered_effect|powerup|energy|sphere|book_|crystal|egg_|eye_bind|cog_bind|piston|chest|turret|火|喷口|光源/i

// Three samples per triangle with area weighting avoid counting unused parts
// of atlases, repeated UV islands and a small cluster of oversampled vertices
// as full-strength energy cores. All positions are local to the primitive.
function measure(g,bin,prim,map,factor,texCoord,skin) {
  const attr=prim.attributes, pos=accessor(g,bin,attr.POSITION)
  const index=prim.indices===undefined?i=>i:accessor(g,bin,prim.indices)
  const n=g.accessors[prim.indices??attr.POSITION].count
  const uv=map&&accessor(g,bin,attr['TEXCOORD_'+texCoord])
  const byJoint=new Map()
  const joints=skin&&attr.JOINTS_0!=null&&accessor(g,bin,attr.JOINTS_0)
  const weights=joints&&accessor(g,bin,attr.WEIGHTS_0)
  let area=0,lit=0,mass=0,xx=0,peak=0
  const center=[0,0,0],rgb=[0,0,0],points=[]
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
  for(let i=0;i<n;i+=3){
    const a=index(i),b=index(i+1),c=index(i+2)
    const x=pos(a),y=pos(a,1),z=pos(a,2)
    const dx=pos(b)-x,dy=pos(b,1)-y,dz=pos(b,2)-z
    const ex=pos(c)-x,ey=pos(c,1)-y,ez=pos(c,2)-z
    const weight=Math.hypot(dy*ez-dz*ey,dz*ex-dx*ez,dx*ey-dy*ex)/6
    if(!Number.isFinite(weight))throw Error('Invalid triangle')
    if(!weight)continue
    area+=weight*3
    for(let k=0;k<3;k++){
      lo[k]=Math.min(lo[k],pos(a,k),pos(b,k),pos(c,k))
      hi[k]=Math.max(hi[k],pos(a,k),pos(b,k),pos(c,k))
    }
    if(!factor)continue
    for(let j=0;j<3;j++){
      const u=j===1?2/3:1/6,v=j===2?2/3:1/6
      const interp=k=>uv(a,k)*(1-u-v)+uv(b,k)*u+uv(c,k)*v
      const offset=map?map.offset(interp(0),interp(1)):0
      const energy=k=>factor[k]*(map?linear[map.data[offset+k]]:1)
      const r=energy(0),green=energy(1),blue=energy(2),q=Math.max(r,green,blue)
      peak=Math.max(peak,q)
      if(q<rules.minLinearPeak)continue
      const p=[x+dx*u+ex*v,y+dy*u+ey*v,z+dz*u+ez*v]
      points.push({p,triangle:i/3,corner:j})
      const w=weight*q
      // Integrate joint weights over the bright samples, not the largest
      // single triangle or a joint sharing a suggestive name.
      if(weights)for(const [vertex,f] of [[a,1-u-v],[b,u],[c,v]]){
        for(let k=0;k<4;k++){
          const contribution=weights(vertex,k)*w*f
          if(!(contribution>0))continue
          const joint=skin.joints[joints(vertex,k)]
          if(!g.nodes[joint])throw Error('Invalid skin joint')
          byJoint.set(joint,(byJoint.get(joint)??0)+contribution)
        }
      }
      for(let k=0;k<3;k++){center[k]+=w*p[k];xx+=w*p[k]*p[k]}
      rgb[0]+=weight*r;rgb[1]+=weight*green;rgb[2]+=weight*blue
      lit+=weight;mass+=w
    }
  }
  if(!mass)return {area,peak:round(peak),samples:0}
  const diagonal=Math.hypot(...hi.map((v,k)=>v-lo[k]))
  const mean=center.map(x=>x/mass)
  const dist=p=>(p[0]-mean[0])**2+(p[1]-mean[1])**2+(p[2]-mean[2])**2
  const nearest=points.reduce((best,cur)=>dist(cur.p)<dist(best.p)?cur:best)
  const drivers=Array.from(byJoint,([node,weight])=>({node,name:g.nodes[node].name,share:round(weight/mass)}))
    .sort((a,b)=>b.share-a.share).slice(0,8)
  return {area,lit,mass,drivers,peak:round(peak),color:tint(rgb),samples:points.length,
    spread:round(Math.sqrt(Math.max(0,xx/mass-mean.reduce((s,x)=>s+x*x,0)))/diagonal),
    triangle:nearest.triangle,corner:nearest.corner,position:nearest.p.map(round)}
}

export async function inspect(file,encoding){
  const raw=readFileSync(file)
  const b=encoding==='deflate'?inflateSync(raw):file.endsWith('.gz')?gunzipSync(raw):raw
  if(ascii(b,0,4)!=='glTF'||b.readUInt32LE(4)!==2||b.readUInt32LE(8)!==b.length)throw Error('Invalid GLB v2')
  const end=20+b.readUInt32LE(12)
  const g=JSON.parse(b.toString('utf8',20,end)),bin=b.subarray(end+8)
  const anchors=[],surfaces=[],ignored=[],lights=[],images=new Map(),used=new Set()
  const parents={}
  const visit=i=>{
    if(used.has(i))return
    used.add(i)
    for(const child of g.nodes[i].children??[]){parents[child]=i;visit(child)}
  }
  for(const index of g.scenes[g.scene??0].nodes)visit(index)
  let total=0,maps=0
  for(const node of used){
    const n=g.nodes[node]
    if(n.name&&pattern.test(n.name))anchors.push({node,name:n.name})
    if(n.extensions?.KHR_lights_punctual)lights.push({node,light:n.extensions.KHR_lights_punctual.light})
    if(n.mesh===undefined)continue
    const mesh=g.meshes[n.mesh]
    for(const [primitive,prim] of mesh.primitives.entries()){
      if((prim.mode??4)!==4)continue
      const m=g.materials?.[prim.material]??{},name=m.name??'',tags=m.extras??{}
      const tex=m.emissiveTexture,mat=prim.material
      const base=m.pbrMetallicRoughness?.baseColorTexture
      if(tex)maps++
      const hidden=/^(splat_|shadowonly)/i.test(name)||(!tex&&!base&&(/^Material_\d+$/.test(name)||(!m.normalTexture&&(tags.sc2Additive||tags.sc2Dissolve))))
      const exclude=hidden?'helper':tags.sc2TeamEmissive?'team':tags.sc2Dissolve?'dissolve':null
      if(exclude){
        ignored.push({mat,name,reason:exclude})
        // Team paint is visible surface area but carries no light energy.
        if(!hidden)total+=measure(g,bin,prim,null,null).area
        continue
      }
      const scale=m.extensions?.KHR_materials_emissive_strength?.emissiveStrength??1
      const emissive=(m.emissiveFactor??[0,0,0]).map(c=>c*scale)
      const factor=Math.max(...emissive)>0?emissive:null
      if(tex?.extensions?.KHR_texture_transform)throw Error('Unresolved emissive UV transform')
      if(tex&&factor&&!images.has(tex.index))images.set(tex.index,await pixels(g,bin,tex.index))
      const stats=measure(g,bin,prim,images.get(tex?.index),factor,tex?.texCoord??0,g.skins?.[n.skin])
      total+=stats.area
      if(tex||factor||tags.sc2Additive)surfaces.push({node,mesh:n.mesh,meshName:n.name,primitive,mat,name,
        skinned:n.skin!==undefined,texture:tex?.index,additive:!!tags.sc2Additive,crystal:!!tags.sc2Crystal,...stats})
    }
  }
  if(!total)throw Error('No visible triangles')
  const energy=surfaces.reduce((s,x)=>s+(x.mass??0),0)
  for(const s of surfaces){
    s.coverage=round((s.lit??0)/total)
    s.share=round((s.mass??0)/(energy||1))
    delete s.area;delete s.lit;delete s.mass
  }
  // WC3 uses zero-scale mesh tracks to switch tiers and forms in one file.
  // Keep ambiguous tracks separate so a death-only mesh cannot supply a lamp.
  const poses=[]
  for(const clip of g.animations??[]){
    if(!/^(stand|attack|walk|glstand)/i.test(clip.name))continue
    const hidden=[],mixed=[]
    for(const channel of clip.channels){
      const {node,path}=channel.target
      if(path!=='scale'||g.nodes[node]?.mesh==null)continue
      const sampler=clip.samplers[channel.sampler],scale=accessor(g,bin,sampler.output)
      const cubic=sampler.interpolation==='CUBICSPLINE'
      let visible=false,collapsed=false
      for(let i=cubic?1:0;i<g.accessors[sampler.output].count;i+=cubic?3:1){
        if(Math.max(Math.abs(scale(i)),Math.abs(scale(i,1)),Math.abs(scale(i,2)))<.0001)collapsed=true
        else visible=true
      }
      if(!visible)hidden.push(node)
      else if(collapsed)mixed.push(node)
    }
    poses.push({name:clip.name,hidden,mixed})
  }
  const rig=g.skins?.[0]?.joints.map(i=>({node:i,name:g.nodes[i].name}))
  const unitScale=g.nodes.find(n=>n.extras?.wc3UnitScale)?.extras.wc3UnitScale
  // Assembly ports are declared on the replacement shell, but their
  // coordinates are in bind space on the original rig or the animated rack.
  const meta=g.nodes.find(n=>n.extras?.ports&&n.extras?.variant)?.extras
  const assembly=meta&&{variant:meta.variant,ports:meta.ports,cells:meta.mechanism?.pod?.cells,
    joints:meta.mechanism?.joints}
  const tracks=(g.animations??[]).filter(c=>/morph|lift|hover|strafe|intercept|recall/i.test(c.name)).map(c=>({
    name:c.name,targets:[...new Set(c.channels.map(a=>a.target.node))].sort((a,b)=>a-b),
    duration:Math.max(...c.samplers.map(s=>g.accessors[s.input].max?.[0]??0)),
  }))
  const anchorParents=Object.fromEntries(anchors.map(a=>[a.node,parents[a.node]??null]))
  return {sha256:digest(b),maps,anchors,lights,ignored,poses,assembly,tracks,parents:anchorParents,rig:unitScale||file.endsWith('/marauder.glb')?rig:undefined,unitScale,surfaces:surfaces.sort((a,b)=>b.share-a.share)}
}
