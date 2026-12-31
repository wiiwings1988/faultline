// PLACEHOLDER_SC2. One terrain-fitted surface shared by the M3 projection
// layers. Each texture has an independent transform and original clock.
import * as T from 'three'
import {castImage} from '../models/wc3/cast-art.ts'
import {applyTacticalGroundDepthBias} from './selection-rings.mjs'

export async function projectionImages(data) {
  if (!data) return
  const images=new Map()
  await Promise.all(Object.entries(data.textures).map(async ([name,url])=>{
    images.set(name,await castImage(url))
  }))
  return images
}

function sample(channel,time) {
  if (typeof channel==='number') return channel
  const {keys,ms,step}=channel, t=time%ms
  if (t<=keys[0][0]) return keys[0][1]
  for(let i=1;i<keys.length;i++){
    const a=keys[i-1],b=keys[i]
    if (t>=b[0]) continue
    return step?a[1]:a[1]+(b[1]-a[1])*(t-a[0])/(b[0]-a[0])
  }
  return keys[keys.length-1][1]
}

function projectedTexture(source,images,mask=false) {
  const map=new T.Texture(images.get(source.image))
  if (!mask) map.colorSpace=T.SRGBColorSpace
  map.center.set(.5,.5)
  map.wrapS=source.wrap&4?T.RepeatWrapping:T.ClampToEdgeWrapping
  map.wrapT=source.wrap&8?T.RepeatWrapping:T.ClampToEdgeWrapping
  map.needsUpdate=true
  return {map,update(ms){
    // The shared cast surface has glTF-style bottom-up V instead of M3's
    // top-down V. Its orientation is fixed even on non-planar terrain.
    map.offset.set(sample(source.tx,ms),-sample(source.ty,ms))
    map.repeat.set(sample(source.sx,ms),sample(source.sy,ms))
    map.rotation=sample(source.angle,ms)
    map.updateMatrix()
    return sample(source.gain,ms)*sample(source.brightness,ms)*(source.emission??1)
  }}
}

export function animatedProjection(name,surface,layers,images) {
  const mesh=new T.Group(),maps=[]
  mesh.visible=false
  mesh.name='SC2 · '+name
  const parts=layers.map(source=>{
    const image=projectedTexture(source,images)
    const mask=source.mask && projectedTexture(source.mask,images,true)
    maps.push(image.map)
    if(mask)maps.push(mask.map)
    const material=applyTacticalGroundDepthBias(new T.MeshBasicMaterial({
      map:image.map,alphaMap:mask?.map??null,blending:T.AdditiveBlending,
      transparent:true,side:T.DoubleSide,depthWrite:false,toneMapped:false,fog:false,
    }),6.8)
    material.forceSinglePass=true
    const node=new T.Mesh(surface.geometry,material)
    node.name=source.image
    node.renderOrder=8
    node.frustumCulled=false
    node.raycast=()=>{}
    mesh.add(node)
    return {material,image,mask}
  })
  return {mesh,maps,fit:surface.fit,update(ms,opacity){
    for (const {material,image,mask} of parts){
      const gain=image.update(ms)*(mask?mask.update(ms):1)
      material.color.setScalar(gain)
      material.opacity=opacity
    }
  },dispose(){
    mesh.removeFromParent()
    surface.geometry.dispose()
    for (const {material} of parts)material.dispose()
    for (const map of maps)map.dispose()
  }}
}
