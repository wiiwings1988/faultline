// PLACEHOLDER_SC2. Non-looping Confirmation and SelectionLocalFlash visuals.
// The input layer owns the confirmed point, its lifetime and the visible target.
import * as T from 'three'
import {materialColor,max,mix,uniform,vec3,vec4} from 'three/tsl'
import {SC2_SCALE} from '../../units/sc2-terran.ts'
import {applyTacticalGroundDepthBias} from './selection-rings.mjs'

const attack=uniform(0).onObjectUpdate(({object})=>object.scClickAttack ?? 0)
const argb=([,r,g,b])=>new T.Color().setRGB(r/255,g/255,b/255,T.SRGBColorSpace)

function material(properties) {
  const m=applyTacticalGroundDepthBias(new T.MeshBasicMaterial({
    transparent:true,side:T.DoubleSide,depthWrite:false,fog:false,toneMapped:false,...properties,
  }),6.8)
  m.forceSinglePass=true
  return m
}

function layerMaterial(layer,map,tint) {
  const mat=material({map,blending:T.AdditiveBlending,vertexColors:true})
  // Core sets the attack tint on the same green confirmation. Preserve
  // sprite intensity when applying red, including pure-green arrow pixels.
  const peak=max(materialColor.r,max(materialColor.g,materialColor.b))
  const rgb=mix(materialColor.rgb,vec3(tint.r,tint.g,tint.b).mul(peak),attack)
  mat.colorNode=vec4(rgb.mul(layer.gain),layer.blend===2 ? 1 : materialColor.a)
  return mat
}

function curve(track,Type) {
  if(track.times.length===1)return ()=>track.values[0]
  const interpolant=new Type('Stand',track.times,track.values.flat()).createInterpolant()
  return ms=>interpolant.evaluate(ms)
}

function plan(data,textures,tint) {
  const bones=data.bones.map(b=>({
    parent:b.parent,visible:b.visible,
    location:curve(b.location,T.VectorKeyframeTrack),
    rotation:curve(b.rotation,T.QuaternionKeyframeTrack),
    scale:curve(b.scale,T.VectorKeyframeTrack),
  }))
  const layers=data.layers.map(layer=>({
    material:layerMaterial(layer,textures[layer.texture],tint),
    order:7+layer.priority*.01,
  }))
  return {data,bones,layers,dispose(){for(const layer of layers)layer.material.dispose()}}
}

function dynamicGeometry(count,indices,uv) {
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage))
  geometry.setAttribute('color',new T.BufferAttribute(new Float32Array(count*4).fill(1),4).setUsage(T.DynamicDrawUsage))
  if(uv)geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.setIndex(indices)
  return geometry
}

function add(root,layer,geometry,name,kind) {
  const mesh=new T.Mesh(geometry,layer.material)
  mesh.name='SC2 '+name
  mesh.frustumCulled=false
  mesh.raycast=()=>{}
  mesh.scClickAttack=Number(kind==='attack')
  mesh.renderOrder=layer.order
  root.add(mesh)
  return mesh
}

function triple(values,middle,f){
  return f<middle ? T.MathUtils.lerp(values[0],values[1],f/middle) :
    T.MathUtils.lerp(values[1],values[2],(f-middle)/(1-middle))
}

// All original Star2Part bursts for the clip share one depth-tested draw.
// Birth times integrate the rate keys and the explicit double pulse at 433ms.
function pulses(root,p,layer,kind) {
  const indices=[],uv=[]
  const n=4,side=n+1
  for(let i=0;i<p.births.length;i++){
    for(let row=0;row<=n;row++)for(let col=0;col<=n;col++){
      const k=uv.length/2
      uv.push(col/n,row/n)
      if(col<n && row<n)indices.push(k,k+side,k+1,k+1,k+side,k+side+1)
    }
  }
  const geometry=dynamicGeometry(uv.length/2,indices,uv)
  const mesh=add(root,layer,geometry,'confirmation rings',kind)
  const {position,color}=geometry.attributes
  return (seconds,bone,pt,heightAt,ground)=>{
    const e=bone.matrix.elements
    let count=0
    for(const birth of p.births){
      const age=seconds-birth
      if(age<0 || age>=p.life)continue
      const size=triple(p.sizes,p.middle,age/p.life)
      const alpha=triple(p.alpha,p.alphaMiddle,age/p.life)
      for(let row=0;row<=n;row++)for(let col=0;col<=n;col++){
        const x=e[12]+(col/n*2-1)*size,z=e[14]+(row/n*2-1)*size
        const lift=heightAt && e[13]<1 ? (heightAt(pt.x+x*SC2_SCALE,pt.y+z*SC2_SCALE)-ground)/SC2_SCALE : 0
        position.setXYZ(count,x,e[13]+age*p.speed+lift,z)
        color.setW(count++,alpha)
      }
    }
    mesh.visible=count>0
    if(count){
      geometry.setDrawRange(0,count/(side*side)*n*n*6)
      position.needsUpdate=color.needsUpdate=true
    }
  }
}

function confirmation(rig,kind,timing) {
  const {data,layers}=rig
  const root=new T.Group()
  root.scale.setScalar(SC2_SCALE)
  const bones=rig.bones.map(()=>({matrix:new T.Matrix4(),lift:0,visible:true}))
  const point=new T.Vector3(),q=new T.Quaternion(),size=new T.Vector3()
  const parts=data.parts.map(part=>{
    const geometry=dynamicGeometry(part.joints.length,part.indices,part.uv)
    const mesh=add(root,layers[part.layer],geometry,'confirmation arrows',kind)
    return {part,mesh,position:geometry.attributes.position}
  })
  const pulse=data.pulse && pulses(root,data.pulse,layers[data.pulse.layer],kind)
  return {root,duration:timing,show(pt,age,heightAt){
    if(age>=timing){
      for(const mesh of root.children)mesh.visible=false
      return
    }
    const ground=heightAt?.(pt.x,pt.y) ?? 0
    root.position.set(pt.x,ground,pt.y)
    const ms=Math.max(0,Math.min(1,age/timing))*data.duration
    for(let i=0;i<bones.length;i++){
      const track=rig.bones[i],bone=bones[i],parent=bones[track.parent]
      bone.matrix.compose(point.fromArray(track.location(ms)),q.fromArray(track.rotation(ms)),size.fromArray(track.scale(ms)))
      if(parent)bone.matrix.premultiply(parent.matrix)
      let visible=track.visible[0][1]
      for(let j=1;j<track.visible.length && track.visible[j][0]<=ms;j++)visible=track.visible[j][1]
      bone.visible=!!visible && (!parent || parent.visible)
      // Fit at the joint, keeping the short-lived arrows rigid in 3D.
      const e=bone.matrix.elements
      bone.lift=heightAt && e[13]<1 ? (heightAt(pt.x+e[12]*SC2_SCALE,pt.y+e[14]*SC2_SCALE)-ground)/SC2_SCALE : 0
    }
    // Vertices are rigid in the source. Keep the animated parent dummies
    // and submit one combined buffer per original draw, not per arrow.
    for(const {part,mesh,position} of parts){
      mesh.visible=bones[part.joints[0]].visible
      if(!mesh.visible)continue
      for(let i=0;i<part.joints.length;i++){
        const bone=bones[part.joints[i]]
        point.fromArray(part.vertices,i*3).applyMatrix4(bone.matrix)
        position.setXYZ(i,point.x,point.y+bone.lift,point.z)
      }
      position.needsUpdate=true
    }
    if(pulse)pulse(ms/1000,bones[data.pulse.bone],pt,heightAt,ground)
  }}
}

// Core's ground and cliff variants share the same local four-part flash.
// Sample the target's actual selection radius and pose, even on a moving unit.
function selection(data,layer,colors,kind) {
  const root=new T.Group()
  const steps=16,indices=[]
  for(let section=0;section<data.segments;section++)for(let i=0;i<steps;i++){
    const k=2*(section*(steps+1)+i)
    indices.push(k,k+1,k+2,k+2,k+1,k+3)
  }
  const geo=dynamicGeometry(2*(steps+1)*data.segments,indices)
  const mesh=add(root,layer,geo,'selection flash',kind)
  const {position,color}=geo.attributes
  let last
  return {root,duration:data.hold,show(pt,age,heightAt,radius){
    mesh.visible=age<data.hold
    if(!mesh.visible)return
    const ground=heightAt?.(pt.x,pt.y) ?? 0
    root.position.set(pt.x,ground+1.05,pt.y)
    const r=radius ?? 20
    const inner=Math.max(0,r-data.inner*SC2_SCALE),outer=r+data.outer*SC2_SCALE
    const tint=kind==='attack' ? colors.Enemy : pt.own || (pt.own==null && pt.friendly) ? colors.Selected :
      pt.friendly || pt.neutral ? colors.Ally : colors.Enemy
    const arc=2*Math.PI/data.segments
    let k=0
    for(let section=0;section<data.segments;section++)for(let i=0;i<=steps;i++){
      const angle=arc*(section+data.fraction*i/steps)+age*data.speed
      const cos=Math.cos(angle),sin=Math.sin(angle)
      for(let j=0;j<2;j++){
        const rr=j===0 ? inner : outer
        const x=rr*cos,z=rr*sin
        position.setXYZ(k,x,heightAt ? heightAt(pt.x+x,pt.y+z)-ground : 0,z)
        if(last!==tint)color.setXYZW(k,tint.r,tint.g,tint.b,data.alpha)
        k++
      }
    }
    position.needsUpdate=true
    if(last!==tint){color.needsUpdate=true;last=tint}
  }}
}

export async function loadSc2ClickArt(data) {
  const images=await Promise.all(data.textures.map(async url=>{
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
  const tint=argb(data.attackTint)
  const colors=Object.fromEntries(Object.entries(data.selection.colors).map(([k,v])=>[k,argb(v)]))
  const ground=plan(data.ground,textures,tint),air=plan(data.air,textures,tint)
  const ring={material:material({vertexColors:true}),order:7.5}
  const active=new Set()
  return {
    textures,colors,circles:data.circles,
    create(kind,target,flying=false){
      const rig=flying ? air : ground
      const seconds=!flying && kind!=='attack' ? data.groundSeconds : rig.data.duration/1000
      const item=target ? selection(data.selection,ring,colors,kind) : confirmation(rig,kind,seconds)
      item.dispose=()=>{
        if(!active.delete(item))return
        item.root.removeFromParent()
        for(const mesh of item.root.children)mesh.geometry.dispose()
      }
      active.add(item)
      return item
    },
    dispose(){
      for(const item of active)item.dispose()
      ground.dispose()
      air.dispose()
      ring.material.dispose()
      for(const map of textures)map.dispose()
      textures.length=0
    },
  }
}
