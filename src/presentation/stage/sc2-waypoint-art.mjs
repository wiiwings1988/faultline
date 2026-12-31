// PLACEHOLDER_SC2. Per-player CommandUIHarness actors for queued orders.
// Tracks, textures and materials belong to the art pool. Marker objects
// only keep their pose, terrain-fitted vertices and draw-time intensities.
import * as T from 'three'
import {materialColor,uniform,vec4} from 'three/tsl'
import {SC2_SCALE} from '../../units/sc2-terran.ts'
import {applyTacticalGroundDepthBias} from './selection-rings.mjs'

const intensity=uniform(1).onObjectUpdate(({object})=>object.scWaypointGain ?? 1)
const opacity=uniform(1).onObjectUpdate(({object})=>object.scWaypointOpacity ?? 1)

function curve(track,Type=T.NumberKeyframeTrack) {
  if(track.times.length===1)return ()=>track.values[0]
  const interpolant=new Type('Stand',track.times,track.values.flat()).createInterpolant()
  return Type===T.NumberKeyframeTrack ? ms=>interpolant.evaluate(ms)[0] : ms=>interpolant.evaluate(ms)
}

function makeLayer(layer,map) {
  const material=applyTacticalGroundDepthBias(new T.MeshBasicMaterial({
    map,transparent:true,side:T.DoubleSide,depthWrite:false,toneMapped:false,fog:false,
    blending:layer.blend===1 ? T.NormalBlending : T.AdditiveBlending,
  }),6.8)
  material.colorNode=vec4(materialColor.rgb.mul(intensity),materialColor.a)
  material.opacityNode=opacity
  material.forceSinglePass=true
  const gain=curve(layer.gain), brightness=curve(layer.brightness)
  const base=layer.diffuseGain && curve(layer.diffuseGain)
  const strength=layer.diffuseBrightness && curve(layer.diffuseBrightness)
  return {material,priority:layer.priority,gain(ms){
    return layer.emission*gain(ms)*brightness(ms)+(base ? base(ms)*strength(ms) : 0)
  }}
}

function partPlan(part,layers) {
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(part.vertices,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(part.uv,2))
  geometry.setIndex(part.indices)
  geometry.computeBoundingSphere()
  return {
    name:part.name,geometry,layer:layers[part.layer],
    location:curve(part.location,T.VectorKeyframeTrack),
    rotation:curve(part.rotation,T.QuaternionKeyframeTrack),
    scale:curve(part.scale,T.VectorKeyframeTrack),
  }
}

function marker(plan,active) {
  const root=new T.Group()
  root.name='SC2 queued '+plan.type
  root.scale.setScalar(SC2_SCALE)
  const sample=new T.Vector3()
  const parts=plan.parts.map(channel=>{
    // Only the horizontal layers follow relief. The falling column is a
    // separate joint, and keeps its native animated height above the point.
    const flat=channel.name!=='Cylinder01'
    const geometry=flat ? channel.geometry.clone() : channel.geometry
    if(flat)geometry.attributes.position.setUsage(T.DynamicDrawUsage)
    const mesh=new T.Mesh(geometry,channel.layer.material)
    mesh.name='SC2 waypoint '+channel.name
    mesh.frustumCulled=false
    mesh.raycast=()=>{}
    mesh.renderOrder=6+channel.layer.priority*.01
    root.add(mesh)
    return {channel,mesh,flat,conformed:false}
  })
  const result={
    root,
    show(pt,seconds,heightAt,alpha=1) {
      const ms=(Math.max(0,seconds)*1000)%plan.duration
      const ground=heightAt?.(pt.x,pt.y) ?? 0
      root.position.set(pt.x,ground,pt.y)
      for(const part of parts){
        const {mesh,channel,flat}=part
        mesh.scWaypointGain=channel.layer.gain(ms)
        mesh.scWaypointOpacity=alpha
        mesh.visible=mesh.scWaypointGain>0 && alpha>0
        if(!mesh.visible)continue
        mesh.position.fromArray(channel.location(ms))
        mesh.quaternion.fromArray(channel.rotation(ms))
        mesh.scale.fromArray(channel.scale(ms))
        if(!flat)continue
        const rest=channel.geometry.attributes.position
        const position=mesh.geometry.attributes.position
        if(heightAt && mesh.scale.y>0){
          mesh.updateMatrix()
          for(let i=0;i<rest.count;i++){
            sample.fromBufferAttribute(rest,i).applyMatrix4(mesh.matrix)
            const height=heightAt(pt.x+sample.x*SC2_SCALE,pt.y+sample.z*SC2_SCALE)
            position.setY(i,rest.getY(i)+(height-ground)/(SC2_SCALE*mesh.scale.y))
          }
          position.needsUpdate=true
          part.conformed=true
        }else if(part.conformed){
          position.copyArray(rest.array)
          position.needsUpdate=true
          part.conformed=false
        }
      }
    },
    dispose() {
      if(!active.delete(result))return
      root.removeFromParent()
      for(const part of parts)if(part.flat)part.mesh.geometry.dispose()
    },
  }
  active.add(result)
  return result
}

// One art instance per player's race. Decode everything up front so that
// appending a new waypoint cannot introduce a texture load or shader variant.
export async function loadWaypointArt(data) {
  const types=[...new Set(Object.values(data.route.displays))]
  const urls=[...new Set(types.flatMap(type=>data[type].layers.map(layer=>layer.url)))]
  const images=await Promise.all(urls.map(async url=>{
    const image=new Image()
    image.src=url
    await image.decode()
    return image
  }))
  const textures=images.map(image=>{
    const map=new T.Texture(image)
    map.colorSpace=T.SRGBColorSpace
    map.flipY=false
    map.needsUpdate=true
    return map
  })
  const plans=new Map()
  for(const type of types){
    const source=data[type]
    const layers=source.layers.map(layer=>makeLayer(layer,textures[urls.indexOf(layer.url)]))
    plans.set(type,{type,layers,duration:source.duration,parts:source.parts.map(p=>partPlan(p,layers))})
  }
  const active=new Set()
  return {
    textures,
    create(kind){
      const plan=plans.get(data.route.displays[kind])
      if(!plan)throw Error('Unknown SC2 queued marker '+kind)
      return marker(plan,active)
    },
    dispose(){
      for(const item of active)item.dispose()
      for(const plan of plans.values()){
        for(const part of plan.parts)part.geometry.dispose()
        for(const layer of plan.layers)layer.material.dispose()
      }
      plans.clear()
      for(const map of textures)map.dispose()
      textures.length=0
    },
  }
}
