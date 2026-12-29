import {DataTexture,LinearFilter,Vector2,Vector3,Vector4} from 'three'
import {If,abs,clamp,cross,dFdx,dFdy,dot,float,length,max,min,mix,sign,smoothstep,sRGBTransferEOTF,sRGBTransferOETF,texture,uniform,vec2,vec3} from 'three/tsl'

import {elevation as cameraPitch} from '../camera.mjs'

// Cross products have opposite orientation on the two rendering backends.
// The battlefield camera is orthographic with a fixed azimuth and pitch.
const eye=vec3(0,Math.sin(cameraPitch),Math.cos(cameraPitch))

// Both textures are linear, world aligned and sampled at texel centres.
// Placeholder ownership stays with the compositor, scene textures with the map.
export function createIndirectUniforms(){
  const empty=new DataTexture(new Uint8Array([0,0,0,255]),1,1)
  empty.minFilter=empty.magFilter=LinearFilter
  empty.needsUpdate=true
  const sampler=()=>Object.assign(texture(empty),{mergeable:false})
  return {
    enabled:uniform(0),baked:sampler(),local:sampler(),invSize:uniform(new Vector2(1,1)),edge:uniform(new Vector2(.5,.5)),
    window:uniform(new Vector4(0,0,1,1)),illumination:uniform(new Vector3(1,1,1)),
    lightDelta:uniform(new Vector3()),horizon:uniform(new Vector4(0,0,0,0)),
    strength:uniform(0),dynamic:uniform(0),empty,dispose:()=>empty.dispose(),
  }
}

export function syncIndirectUniforms(u,field){
  const active=field?.baked && field?.local
  u.enabled.value=active?1:0
  u.baked.value=active?field.baked:u.empty
  u.local.value=active?field.local:u.empty
  if(!active)return
  u.invSize.value.set(1/field.width,1/field.height)
  u.edge.value.set(.5/field.baked.image.width,1/field.baked.image.height)
  u.window.value.copy(field.window)
  u.illumination.value.copy(field.illumination)
  if(field.lightDelta)u.lightDelta.value.copy(field.lightDelta)
  else u.lightDelta.value.set(0,0,0)
  if(field.horizon)u.horizon.value.copy(field.horizon)
  else u.horizon.value.set(0,0,0,0)
  u.strength.value=field.strength
  u.dynamic.value=field.dynamic
}

export function applyIndirectLighting(u,color,world,raw,h=float(0)){
  // Derivative-based receiver normals need all four lanes of the fragment
  // quad before branching on sky, deep water or specular/emissive peaks.
  const areaNormal=cross(dFdx(world),dFdy(world)).toVar()
  const mapUV=world.xz.mul(u.invSize)
  const inside=min(mapUV,mapUV.oneMinus())
  const area=smoothstep(-.001,.003,min(inside.x,inside.y))
  const luma=dot(raw,vec3(.2126,.7152,.0722))
  const peak=max(raw.r,max(raw.g,raw.b))
  const diffuse=smoothstep(.46,.91,peak).oneMinus().mul(smoothstep(.008,.082,luma))
  const shoreline=smoothstep(-38,-25,world.y)
  const out=color.toVar()
  If(h.lessThan(.9999).and(area.greaterThan(0)).and(shoreline.greaterThan(0)).and(diffuse.greaterThan(0)),()=>{
    const nearUV=world.xz.sub(u.window.xy).mul(u.window.zw)
    const safeUV=clamp(mapUV,u.edge,u.edge.oneMinus()).mul(vec2(1,.5))
    const baked=u.baked.sample(safeUV).level(0)
    const rising=u.baked.sample(safeUV.add(vec2(0,.5))).level(0)
    const local=u.local.sample(nearUV).level(0)
    // Fade outside the surveyed rectangle and above nearby surfaces. Sky,
    // airborne silhouettes and the lower lip of the sea are not receivers.
    const edge=min(nearUV,nearUV.oneMinus())
    const near=smoothstep(.004,.045,min(edge.x,edge.y))
    const height=local.a.mul(320).sub(64)
    const reach=mix(float(1),smoothstep(24,114,world.y.sub(height)).oneMinus(),near)
    const amount=area.mul(reach).mul(shoreline).mul(diffuse)
    If(amount.greaterThan(0),()=>{
      // This pass operates on a display-referred colour. Return to linear
      // light for incident energy and visibility, then re-encode just once.
      const base=sRGBTransferEOTF(max(color,vec3(0)))
      const normal=areaNormal.div(max(.00001,length(areaNormal)))
      const side=float(1).sub(abs(normal.y))
      const altitude=world.y.sub(rising.a.mul(320).sub(64))
      const elevation=smoothstep(1.5,26,altitude)
      const wall=side.mul(.78).add(elevation.mul(.22))
      const sheltered=baked.a.oneMinus()
      const skyLoss=sheltered.mul(.77).mul(u.strength).mul(elevation.mul(.35).oneMinus())
      // The sky fills an open shadow from above. Recesses lose this cool
      // component first and keep the warmer, short-range reflected light.
      const direct=base.mul(vec3(1).sub(vec3(1.03,1,.89).mul(skyLoss)))
      // First-order change of incidence relative to the baked sun. Keep
      // both static lobes, AO and nearby lamps independent of one another.
      const facing=dot(normal,u.lightDelta).mul(sign(dot(normal,eye)))
      const transfer=clamp(facing.add(1),.45,1.5).toVar()
      // No horizon fetch on open ground, beyond the local grid or at the
      // baked angle. Only probe receivers with a wall or shelter nearby.
      If(u.horizon.w.greaterThan(.005).and(near.greaterThan(.01)).and(max(wall,sheltered).greaterThan(.01)),()=>{
        const probe=nearUV.add(u.horizon.xy)
        const border=min(probe,probe.oneMinus())
        const valid=smoothstep(.005,.045,min(border.x,border.y)).mul(near)
        const crest=u.local.sample(probe).level(0).a.mul(320).sub(64)
        const rise=crest.sub(max(height,world.y)).sub(u.horizon.z)
        const shadow=smoothstep(1.5,24,rise).mul(valid).mul(u.horizon.w)
        transfer.mulAssign(shadow.oneMinus())
      })
      const irradiance=baked.rgb.mul(1/3).add(rising.rgb.mul(.85).mul(wall))
        .mul(u.illumination).mul(u.strength).mul(transfer)
        .add(local.rgb.mul(near).mul(u.dynamic).mul(1.48))
      // Estimate diffuse response from the visible receiver, attenuating
      // specular glints, illuminated markers and high-saturation team paint.
      const receiver=mix(vec3(luma),base,.72).mul(.92).add(vec3(.077))
      const reflected=receiver.mul(irradiance)
      const result=sRGBTransferOETF(max(direct.add(reflected),vec3(0)))
      const chroma=peak.sub(min(raw.r,min(raw.g,raw.b)))
      out.assign(mix(color,result,amount.mul(smoothstep(.19,.54,chroma).mul(.68).oneMinus())))
    })
  })
  return out
}
