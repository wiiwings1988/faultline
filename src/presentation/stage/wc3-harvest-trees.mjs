// PLACEHOLDER_WC3. Local HD variants share seasonal materials and the battlefield
// light and shadow passes. No decorative tree is spawned by this module.
import * as T from 'three'
import {attachBattleWeatherCoat} from '../models/weather-coat.mjs'
import {elevation} from './camera.mjs'

const sinPitch=Math.sin(elevation), cosPitch=Math.cos(elevation)
const key = (x,y) => x+','+y
export function indexTreePlacements(placements) {
  const index=new Map()
  for (const row of placements ?? []) index.set(key(row.x,row.y),row)
  return index
}

function decode(encoded,Element) {
  const bytes=Uint8Array.fromBase64 ? Uint8Array.fromBase64(encoded) :
    Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))
  return new Element(bytes.buffer,bytes.byteOffset,bytes.length/Element.BYTES_PER_ELEMENT)
}

export function treeGeometry(raw) {
  const geo=new T.BufferGeometry()
  for(const [name,width] of [['position',3],['normal',3],['uv',2]]) {
    geo.setAttribute(name,new T.BufferAttribute(decode(raw[name],Float32Array),width))
  }
  geo.setIndex(new T.BufferAttribute(decode(raw.index,Uint16Array),1))
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  const leaves=new T.Box3(), point=new T.Vector3()
  const pos=geo.attributes.position
  for(let i=raw.crownStart;i<pos.count;i++) leaves.expandByPoint(point.fromBufferAttribute(pos,i))
  const middle=leaves.getCenter(new T.Vector3())
  const half=leaves.getSize(new T.Vector3()).multiplyScalar(.5)
  // Bake a soft contact gradient into the shared mesh, not into each
  // instance. Retain the supplied crown, alpha cutout and shadow outline.
  const shade = new Float32Array(pos.count*3)
  for (let i=0;i<pos.count;i++) {
    const h=pos.getY(i)
    const canopy=T.MathUtils.smoothstep(h,middle.y-half.y,middle.y+half.y)
    const value=i<raw.crownStart ? .68+.32*T.MathUtils.smoothstep(h,-3,24) : .83+.2*canopy
    shade.set([value,value,value],i*3)
  }
  geo.setAttribute('color',new T.BufferAttribute(shade,3))
  return {geo,middle,half}
}

function material(map,normalMap,orm) {
  const base=new T.MeshStandardMaterial({
    map,normalMap,aoMap:orm,roughnessMap:orm,metalnessMap:orm,
    metalness:1,roughness:1,aoMapIntensity:.8,alphaTest:.48,vertexColors:true,
    side:T.DoubleSide,shadowSide:T.DoubleSide,
  })
  return attachBattleWeatherCoat(base,{scenery:true,snowWeight:.45,wetWeight:.65,groundDust:.08})
}

export async function loadTreeKit(pack,kinds) {
  if (!pack?.skins || ![2,3].includes(pack.version)) return null
  const used=[...kinds].filter(k=>Object.hasOwn(pack.skins,k))
  if (!used.length) return null
  const maps=new Map(), surfaces=new Map(), families=new Map(), profiles=new Map()
  const loader=new T.TextureLoader()
  const dispose=()=>{
    for(const map of maps.values())map.dispose()
    for(const surface of surfaces.values())surface.dispose()
    for(const models of families.values())for(const tree of models)tree.geo.dispose()
  }
  try {
    // The local package stores all shared skins. Decode only the images
    // actually needed by this map, including its alternate blighted states.
    const requests=new Map()
    for(const kind of used)for(const skin of Object.values(pack.skins[kind])) {
      for(const [layer,id] of Object.entries(skin))requests.set(id,layer)
    }
    const loads=await Promise.allSettled([...requests].map(async ([id,layer])=>{
      const image=await loader.loadAsync(pack.textures[id])
      maps.set(id,image)
      image.flipY=false
      image.wrapS=image.wrapT=T.RepeatWrapping
      image.colorSpace=layer==='diffuse'?T.SRGBColorSpace:T.NoColorSpace
    }))
    const failed=loads.find(job=>job.status==='rejected')
    if (failed) throw failed.reason
    for (const kind of used) {
      // A mixed map may use variant 0 of two unrelated tree families.
      // Material sharing never changes the geometry or the hit bounds.
      const source=pack.version===3 ? pack.profiles[kind] : {family:'lordaerontree'}
      const {family}=source
      if (!families.has(family)) {
        const list=pack.version===3 ? pack.families[family] : pack.variants
        const models=[]
        families.set(family,models)
        for (const entry of list) models.push(treeGeometry(entry))
      }
      const variants=families.get(family)
      const states={...source,variants}
      for(const [state,skin] of Object.entries(pack.skins[kind])) {
        const ids=[skin.diffuse,skin.normal,skin.orm]
        const key=ids.join(',')
        if (!surfaces.has(key)) surfaces.set(key,material(...ids.map(id=>maps.get(id))))
        states[state]=variants.map(({geo})=>[{geometry:geo,material:surfaces.get(key)}])
      }
      profiles.set(kind,states)
    }
    return {profiles,dispose}
  } catch(error) {
    dispose()
    throw error
  }
}

// MDX X/Y/Z becomes scene Z/X/Y. The map reader reflects the map's
// northing into world Z. A tree facing 270 degrees has zero scene yaw.
export function treePlacement(e,index,variants,profile) {
  const row=index.get(key(e.x,e.y))
  // Keep an unannotated or custom map deterministic across unit ID changes.
  const hash=(Math.imul(e.x+29,73856093)^Math.imul(e.y+17,19349663))>>>0
  const number=row?.variant
  const variant=Number.isInteger(number)&&number>=0&&number<variants.length ? number : hash%variants.length
  const yaw=Math.PI*.5+(row?.angle ?? profile?.yaw ?? Math.PI*1.5)
  const lo=profile?.minScale ?? .8, hi=profile?.maxScale ?? 1.2
  const scale=row?.scale ?? lo+((hash>>>12)%401)/400*(hi-lo)
  const sx=row?.scaleY ?? scale, sy=row?.scaleZ ?? scale, sz=row?.scaleX ?? scale
  const {middle,half}=variants[variant]
  const c=Math.cos(yaw),s=Math.sin(yaw)
  const xHalf=Math.hypot(half.x*sx*c,half.z*sz*s)
  const zHalf=Math.hypot(half.z*sz*c,half.x*sx*s)
  return {kindId:row?.kindId,variant,yaw,sx,sy,sz,
    offsetX:middle.x*sx*c + middle.z*sz*s,
    offsetZ:middle.z*sz*c - middle.x*sx*s,
    height:middle.y*sy,
    width:xHalf*.92,
    radius:Math.hypot(half.y*sy*cosPitch,zHalf*sinPitch)*.95,
  }
}

// Nearby crowns belong to the same grove. A smaller position-keyed
// variation separates repeated silhouettes without disturbing DOO poses.
export function groveTint(x,y,blighted=false) {
  let n=Math.imul(Math.round(x*4),0x45d9f3b)^Math.imul(Math.round(y*4),0x27d4eb2d)
  n=Math.imul(n^(n>>>16),0x7feb352d)
  const scatter=((n^(n>>>15))>>>0)/4294967296-.5
  const patch=.54*Math.sin(.017*x+.006*y+Math.sin(.021*y))+
    .46*Math.cos(.016*y-.009*x+.7*Math.sin(.013*x))
  const value=.98+.055*patch+.14*scatter
  const warmth=(blighted?.012:.052)*(patch+scatter*.63)
  return new T.Color(value+warmth,value,value-warmth)
}

export function findTreeProfile(item,index,profiles) {
  return profiles.get(index.get(key(item.x,item.y))?.kindId)
}

export function treePickScore(p,camera,e,pose) {
  const foot=camera.project(e.x,e.y,1)
  const anchor=camera.project(e.x,e.y,pose.height)
  const scale=camera.scale
  // In dense original rows two trunks can project onto the same column.
  // A click directly on a root must beat any other trunk crossing it.
  const base=Math.hypot(p.x-foot.x,p.y-foot.y)/Math.max(4,e.resource.radius*.55*scale)
  if (base<=1) return base-1
  const x=anchor.x+pose.offsetX*scale, y=anchor.y+pose.offsetZ*sinPitch*scale
  const crown=Math.hypot((p.x-x)/Math.max(8,pose.width*scale),(p.y-y)/Math.max(8,pose.radius*scale))
  const trunk=Math.hypot(p.x-foot.x,Math.max(0,y-p.y,p.y-foot.y))/Math.max(5,e.resource.radius*.62*scale)
  return Math.min(crown,trunk+Math.min(.18,.016*base))
}
