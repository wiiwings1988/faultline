// PLACEHOLDER_WC3. Default.TargetPointConfirm and TargetUnitConfirm are
// shared by all four skins. Queue flags and building rallies are separate.
import * as T from 'three'
import {materialColor,uniform,vec4} from 'three/tsl'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {RENDER_ORDER} from '../render-order.mjs'

const tint=uniform(new T.Color()).onObjectUpdate(({object},node)=>{
  if(object.wcConfirmColor)node.value.copy(object.wcConfirmColor)
  else node.value.setRGB(1,1,1)
})
const opacity=uniform(1).onObjectUpdate(({object})=>object.wcConfirmAlpha ?? 1)

function makeMaterial(source,map) {
  const mat=new MeshBasicNodeMaterial({
    map,side:T.DoubleSide,transparent:true,depthWrite:false,toneMapped:false,fog:false,
    alphaTest:source.filter===1 ? .5 : 0,
  })
  mat.colorNode=vec4(materialColor.rgb.mul(tint),materialColor.a)
  mat.opacityNode=opacity
  mat.forceSinglePass=true
  return mat
}

function segment(track,time) {
  let i=0
  while(i<track.length-2 && time>=track[i+1][0])i++
  return i
}

// MDX stores in/out derivatives scaled to the segment, in the same units
// as the value. They are not glTF derivatives per second.
function hermite(keys,time,out) {
  const i=segment(keys,time),a=keys[i],b=keys[i+1]
  const t=(time-a[0])/(b[0]-a[0]),u=1-t
  const aa=u*u*(1+2*t), bb=t*t*(1+2*u), da=t*u*u, db=-t*t*u
  return out.set(
    aa*a[1]+bb*b[1]+da*a[7]+db*b[4],
    aa*a[2]+bb*b[2]+da*a[8]+db*b[5],
    aa*a[3]+bb*b[3]+da*a[9]+db*b[6],
  )
}

// Quaternion cubic control points are rotations. Interpolate the endpoints
// and the tangent pair on the unit sphere before blending the two arcs.
function rotations(keys) {
  return keys.map(row=>({
    time:row[0],q:new T.Quaternion().fromArray(row,1).normalize(),
    incoming:new T.Quaternion().fromArray(row,5).normalize(),
    outgoing:new T.Quaternion().fromArray(row,9).normalize(),
  }))
}

function jointPlan(joint) {
  return {...joint,pivot:new T.Vector3().fromArray(joint.pivot),turns:rotations(joint.rotation)}
}

function arrowPlan(source) {
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(source.vertices,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(source.uv,2))
  geometry.setIndex(source.indices)
  // Scratch values belong to this art pool and never escape a synchronous sample.
  return {geometry,joints:source.joints.map(jointPlan),
    scale:new T.Vector3(),offset:new T.Vector3(),point:new T.Vector3(),
    turn:new T.Quaternion(),control:new T.Quaternion()}
}

// All 30 vertices keep their original weights (one rigid parent each).
// Update one small vertex buffer per active click, never three draw calls.
function arrows(plan,mesh,time) {
  const {rest,joints,scale,offset,point,turn,control}=plan
  const pos=mesh.geometry.attributes.position
  for(const joint of joints) {
    const i=segment(joint.rotation,time),a=joint.turns[i],b=joint.turns[i+1]
    const t=(time-a.time)/(b.time-a.time)
    turn.slerpQuaternions(a.q,b.q,t)
    control.slerpQuaternions(a.outgoing,b.incoming,t)
    turn.slerp(control,2*t*(1-t))
    hermite(joint.scale,time,scale)
    hermite(joint.translation,time,offset).add(joint.pivot)
    for(const index of joint.vertices) {
      point.fromBufferAttribute(rest,index).sub(joint.pivot).multiply(scale).applyQuaternion(turn).add(offset)
      pos.setXYZ(index,point.x,point.y,point.z)
    }
  }
  pos.needsUpdate=true
}

function ringPlan(source) {
  // Subdivide the original four-corner decal for relief. Preserve UV overscan
  // and scale the visible band, not the transparent border, to the target ring.
  const v=source.vertices,uv=source.uv
  const geometry=new T.PlaneGeometry(2,2,10,10)
  const pos=geometry.attributes.position, tex=geometry.attributes.uv
  const radius=(v[6]-v[0])*.5*source.ringFraction
  for(let i=0;i<pos.count;i++) {
    const u=tex.getX(i),w=1-tex.getY(i)
    pos.setXYZ(i,T.MathUtils.lerp(v[0],v[6],u)/radius,v[1],T.MathUtils.lerp(v[2],v[5],w)/radius)
    tex.setXY(i,T.MathUtils.lerp(uv[0],uv[4],u),T.MathUtils.lerp(uv[1],uv[3],w))
  }
  return {geometry,radius,alpha:source.alpha}
}

function ringFade(keys,time) {
  const [a,b]=keys,t=(time-a[0])/(b[0]-a[0]),u=1-t
  return u*u*u*a[1]+3*u*u*t*a[3]+3*u*t*t*b[2]+t*t*t*b[1]
}

function instance(plan,kind,target,colors,live) {
  const root=new T.Group()
  root.name=target?'WC3 TargetUnitConfirm':'WC3 TargetPointConfirm'
  const geo=plan.geometry.clone()
  const pos=geo.attributes.position
  pos.setUsage(T.DynamicDrawUsage)
  const mesh=new T.Mesh(geo,plan.material)
  mesh.renderOrder=RENDER_ORDER.SELECTION_RING+4
  mesh.frustumCulled=false
  mesh.raycast=()=>{}
  mesh.wcConfirmAlpha=1
  mesh.wcConfirmColor=colors.friend
  root.add(mesh)
  let lastX,lastZ,lastRadius,lastHeight,lastAge
  const marker={
    root,duration:plan.duration,
    show(pt,age,heightAt,radius=plan.radius) {
      const t=Math.max(0,age)
      mesh.visible=t<plan.duration
      if(!mesh.visible)return
      const ground=heightAt?.(pt.x,pt.y) ?? 0
      root.position.set(pt.x,ground,pt.y)
      mesh.wcConfirmColor=kind==='attack' ? colors.enemy : !target ? colors.friend :
        pt.neutral ? colors.neutral : pt.friendly===false ? colors.enemy : colors.friend
      if(!target) {
        if(t!==lastAge)arrows(plan,mesh,t)
        lastAge=t
        return
      }
      // The confirmation stays at a flyer's projected foot, like selection.
      mesh.wcConfirmAlpha=ringFade(plan.alpha,t)
      if(lastX===pt.x && lastZ===pt.y && radius===lastRadius && lastHeight===heightAt)return
      lastX=pt.x
      lastZ=pt.y
      lastRadius=radius
      lastHeight=heightAt
      mesh.scale.set(radius,1,radius)
      for(let i=0;i<pos.count;i++) {
        const y=heightAt ? heightAt(pt.x+pos.getX(i)*radius,pt.y+pos.getZ(i)*radius)-ground : 0
        pos.setY(i,plan.rest.getY(i)+y)
      }
      pos.needsUpdate=true
    },
    dispose() {
      if(!live.delete(marker))return
      root.removeFromParent()
      geo.dispose()
    },
  }
  live.add(marker)
  return marker
}

// The pack contains both source bitmaps. Decode before the stage warms the
// materials and creates its bounded pool. show() does no I/O or compilation.
export async function loadWc3ClickArt(data) {
  const sources=[data.point,data.unit,...(data.circles ?? [])]
  const images=await Promise.all(sources.map(async source=>{
    const image=new Image()
    image.src=source.url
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
  const point=arrowPlan(data.point), unit=ringPlan(data.unit)
  const plans=[point,unit]
  for(const [i,plan] of plans.entries()) {
    plan.duration=sources[i].duration
    plan.material=makeMaterial(sources[i],textures[i])
    plan.rest=plan.geometry.attributes.position
  }
  const colors=Object.fromEntries(Object.entries(data.colors).map(([key,[r,g,b]])=>
    [key,new T.Color().setRGB(r/255,g/255,b/255,T.SRGBColorSpace)]))
  const live=new Set()
  return {
    textures,colors,circles:data.circles?.map(({maxSize,hover,fraction},i)=>({maxSize,hover,fraction,map:textures[i+2]})),
    create(kind,target) {return instance(target?unit:point,kind,target,colors,live)},
    dispose() {
      for(const item of live)item.dispose()
      for(const plan of plans) {
        plan.material.dispose()
        plan.geometry.dispose()
      }
      for(const texture of textures)texture.dispose()
    },
  }
}
