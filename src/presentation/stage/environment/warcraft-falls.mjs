// PLACEHOLDER_WC3. Reforged LWw0, with the Sunken Ruins water textures.
// Vertex X runs down the channel, Y spans the lip and Z is elevation.
import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {attribute,float,floor,fract,mod,normalMap,texture,uniform,uv,vec2} from 'three/tsl'
import {landscapeAssets} from './wc3-scenery-index.mjs'

const scale=.375
const median=(a,b,c)=>a+b+c-Math.min(a,b,c)-Math.max(a,b,c)
const smooth=T.MathUtils.smoothstep

// The DOO points straddle the waterfall rather than marking its lip.
// Sample both pools along the authored facing, ignoring a lone raised bank.
export function fallSite(p,relief) {
  const dx=Math.cos(p.angle), dz=-Math.sin(p.angle)
  const topAt=d=>relief.waterHeightAt(p.x+dx*d,p.y+dz*d)
  const high=median(topAt(-92),topAt(-72),topAt(-56))
  const low=median(topAt(56),topAt(72),topAt(92))
  if (!(high-low>3)) return
  const mid=(high+low)*.5
  let lip=0
  for (let d=-56,h=topAt(d);d<56;d+=4) {
    const next=topAt(d+4)
    if (h>=mid && next<mid) {
      lip=d+4*(h-mid)/(h-next)
      break
    }
    h=next
  }
  const k=p.scale??1
  const sx=(p.scaleX??k)*scale, sy=(p.scaleY??k)*scale, sz=(p.scaleZ??k)*scale
  return {x:p.x,z:p.y,dx,dz,sx,sy,sz,high,low,lip,
    phase:Math.abs(Math.round(p.x*19+p.y*37))%49}
}

export function fallFrame(pack,time) {
  const ms=((time*1000)%pack.periodMs+pack.periodMs)%pack.periodMs
  let i=0
  while (i+1<pack.frames.length && ms>=(pack.frames[i]+pack.frames[i+1])*.5) i++
  return i
}

// Divide opacity where the original author stacked two or more emitters.
// Include facing: sprays from opposite banks do not cover the same stream.
export function fallDensity(site,sites) {
  let area=1
  for (const other of sites) {
    if (other===site) continue
    const x=other.x-site.x,z=other.z-site.z
    const across=Math.abs(site.dz*x-site.dx*z), along=Math.abs(site.dx*x+site.dz*z)
    const facing=Math.max(0,other.dx*site.dx+other.dz*site.dz)
    area+=facing*(1-smooth(across,4,122*(site.sy+other.sy)))*(1-smooth(along,4,57))
  }
  return 1/area
}

const layerOrder={base:3,fade:4,curtain:5,spray:6,mist:7}
function atlasUV(sheet,frame) {
  const column=mod(frame,sheet.cols), row=floor(frame.div(sheet.cols))
  // Repeat UV within a single frame. Half-texel guards prevent samples
  // from the next frame bleeding into the broad strips at the sides.
  const pixel=vec2(1/sheet.width,1/sheet.height)
  const local=fract(uv()).mul(pixel.oneMinus()).add(pixel.mul(.5))
  return vec2(column,row).add(local).div(vec2(sheet.cols,sheet.rows))
}

function waterMaterial(layer,pack,maps,clock) {
  const name=layer.name
  const animated=name!=='base'
  const frame=animated ? mod(clock.add(attribute('fallPhase','float')),pack.frames.length) : float(0)
  const coords=atlasUV(pack.sheets[name],frame)
  const color=texture(maps.get(name),coords)
  const mat=new MeshStandardNodeMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,roughness:.43,metalness:0,
    alphaTest:.006,forceSinglePass:true,
  })
  mat.name='LWw0.'+name
  mat.colorNode=color.rgb
  mat.opacityNode=color.a.mul(layer.opacity).mul(attribute('coverage','float'))
  if (name==='curtain'||name==='fade') {
    const normal=texture(maps.get('normal'),atlasUV(pack.sheets.normal,frame))
    mat.normalNode=normalMap(normal.rgb,vec2(.46,.46))
  }
  return mat
}

function displacements(raw) {
  if (!raw) return
  const data=Uint8Array.fromBase64?Uint8Array.fromBase64(raw):Uint8Array.from(atob(raw),c=>c.charCodeAt(0))
  return new Int16Array(data.buffer,data.byteOffset,data.byteLength/2)
}

export function fallLayer(layer,sites,relief) {
  const count=layer.position.length/3
  const geometry=new T.BufferGeometry()
  const xyz=[],tex=[],indices=[],phase=[],cover=[]
  const shift=displacements(layer.displacements)
  let span=0
  for(let i=1;i<layer.position.length;i+=3)span=Math.max(span,Math.abs(layer.position[i]))
  for (const site of sites) {
    const base=xyz.length/3
    const {x,z,dx,dz,sx,sy,sz,lip,high,low}=site
    const weight=fallDensity(site,sites)
    for(let i=0;i<count;i++){
      const u=layer.position[i*3], v=layer.position[i*3+1], h=layer.position[i*3+2]
      // Place the curved top just upstream of the bank's midpoint. The
      // native X=65 mid-drop then clears the sloping, triangulated lip
      // instead of cutting through it. Keep the 3/8 horizontal scale.
      const forward=lip+(u-24)*sx, side=v*sy
      const wx=x+dx*forward+dz*side, wz=z+dz*forward-dx*side
      const bed=relief.waterHeightAt(wx,wz)
      const height=T.MathUtils.clamp((h+240)/420,0,1)
      let y=low+(high-low)*height
      if (layer.name==='mist') y=low+1.5+Math.max(0,h+58)*sz*.32
      if (layer.name==='spray') y+=Math.max(0,h-175)*sz*.49
      // Cut off sheets intruding into dry rock, keep the stream above
      // the surface depth buffer and let the lip join the upper pool.
      const edge=1-smooth(Math.abs(v)/span,.68,1)
      const wet=1-smooth(bed-high,2,12)
      cover.push(edge*wet*weight)
      const gap=layer.name==='base'?.67:layer.name==='mist'?1.4:1.65
      xyz.push(wx,Math.max(bed,y)+gap,wz)
      tex.push(layer.uv[i*2],layer.uv[i*2+1])
      phase.push(site.phase)
    }
    for(const n of layer.index) indices.push(base+n)
  }
  const position=new T.Float32BufferAttribute(xyz,3)
  geometry.setAttribute('position',position)
  geometry.setAttribute('uv',new T.Float32BufferAttribute(tex,2))
  geometry.setAttribute('fallPhase',new T.Float32BufferAttribute(phase,1))
  geometry.setAttribute('coverage',new T.Float32BufferAttribute(cover,1))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  geometry.boundingSphere.radius+=24
  if (shift) position.setUsage(T.DynamicDrawUsage)
  return {geometry,update(frame,length) {
    if (!shift) return
    for(let n=0;n<sites.length;n++) {
      const site=sites[n]
      const at=((frame+site.phase)%length)*count
      for(let i=0;i<count;i++) {
        const j=n*count+i
        const move=shift[at+i]*site.sx/100
        const x=xyz[3*j]+move*site.dx,z=xyz[3*j+2]+move*site.dz
        position.setXYZ(j,x,Math.max(xyz[3*j+1],relief.waterHeightAt(x,z)+1.1),z)
      }
    }
    position.needsUpdate=true
  }}
}

export async function addFalls(root,scene,relief,loader) {
  if (!landscapeAssets.falls||scene.tileset!=='Z'||!relief?.waterHeightAt) return
  const sites=scene.props.filter(p=>p.kindId==='LWw0').map(p=>fallSite(p,relief)).filter(Boolean)
  if(!sites.length) return
  const pack=(await loader.loadModule(landscapeAssets.falls)).default
  if (pack.version!==1 || !pack.frames?.length) throw Error('无法读取本地 LWw0 瀑布序列')
  const group=new T.Group()
  group.name='warcraft.LWw0'
  const clock=uniform(0), images=new T.TextureLoader(), maps=new Map(), layers=[]
  function dispose(){
    group.removeFromParent()
    for(const mesh of group.children) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
    group.clear()
    for(const map of maps.values()) map.dispose()
    maps.clear()
  }
  try {
    const loads=await Promise.allSettled(Object.entries(pack.sheets).map(async ([name,sheet])=>{
      const image=await images.loadAsync(sheet.url)
      maps.set(name,image)
      image.flipY=false
      image.colorSpace=name==='normal'?T.NoColorSpace:T.SRGBColorSpace
      image.generateMipmaps=false
      image.minFilter=T.LinearFilter
    }))
    const rejected=loads.find(job=>job.status==='rejected')
    if (rejected) throw rejected.reason
    for(const layer of pack.meshes) {
      const part=fallLayer(layer,sites,relief)
      const mesh=new T.Mesh(part.geometry,waterMaterial(layer,pack,maps,clock))
      mesh.name='warcraft.LWw0.'+layer.name
      mesh.renderOrder=layerOrder[layer.name]
      mesh.receiveShadow=true
      group.add(mesh)
      layers.push(part)
    }
    root.add(group)
  } catch(error) {
    dispose()
    throw error
  }
  let previous=-1
  return {count:sites.length,dispose,update(time,camera){
    const b=camera?.bounds()
    group.visible=!b||sites.some(s=>s.x>=b.x-160&&s.x<=b.x+b.w+160&&s.z>=b.y-160&&s.z<=b.y+b.h+190)
    if (!group.visible) return
    const frame=fallFrame(pack,time)
    if (previous===frame) return
    previous=clock.value=frame
    for (const part of layers) part.update(frame,pack.frames.length)
  }}
}
