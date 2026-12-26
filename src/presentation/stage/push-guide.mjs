import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, uniform, texture, attribute, varying, positionLocal,
  float, int, vec2, vec3, vec4, ivec2,
  mix, smoothstep, clamp, step, abs, sin, fract, mod, round,
  min, max, dot, length, fwidth, Loop, If, Continue, Discard,
} from 'three/tsl'
import {RENDER_ORDER} from '../render-order.mjs'
import {mutableTexture} from './renderer.mjs'
import {FIREBAT,fireProfile,groupPushYaw} from '../../units/firebat.ts'

// One common bearing, individual origins and heat. A basic attack has a shorter
// reach, but aiming Q must already show the footprint of the next push.
export function pushLanes(selection,cursor,viewerTeam=0) {
  if (!cursor) return null
  const units=selection.filter(e=>e.team===viewerTeam && e.firebat && !['vent','push'].includes(e.firebat.mode))
  const yaw=groupPushYaw(units,cursor.x,cursor.y)
  if (yaw===null) return null
  const lanes=units.map(({x,y,firebat})=>{
    const {reach,halfWidth}=fireProfile({...firebat,mode:'push'})
    return {x,y,reach,halfWidth}
  })
  return {yaw,lanes}
}

const ink = Fn(([x, width, aa]) => {
  return float(1.0).sub(smoothstep(width.sub(aa), width.add(aa), abs(x)))
})

function makeEmptyLanesTex() {
  const tex = new T.DataTexture(new Float32Array(4), 1, 1, T.RGBAFormat, T.FloatType)
  tex.minFilter = tex.magFilter = T.NearestFilter
  tex.needsUpdate = true
  return tex
}

// Tile each source independently so a dispersed selection never needs a
// map-sized overlay. The grid follows surface height; actors still occlude it.
const columns=12,rows=8,vertices=(columns+1)*(rows+1)
function sheet(capacity) {
  const geometry=new T.BufferGeometry()
  const indices=[],ids=new Float32Array(capacity*vertices)
  for(let n=0;n<capacity;n++){
    ids.fill(n,n*vertices,(n+1)*vertices)
    for(let j=0;j<rows;j++) for(let i=0;i<columns;i++){
      const a=n*vertices+j*(columns+1)+i,b=a+columns+1
      indices.push(a,b,a+1,a+1,b,b+1)
    }
  }
  geometry.setIndex(indices)
  geometry.setAttribute('laneId',new T.BufferAttribute(ids,1))
  geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(capacity*vertices*3),3).setUsage(T.DynamicDrawUsage))
  return geometry
}

export class PushGuide {
  capacity = 0
  constructor(scene) {
    const initialTex = makeEmptyLanesTex()
    const lanesTex = mutableTexture(initialTex)
    const countU = uniform(0, 'int')
    const originRatioU = uniform(FIREBAT.originRatio)
    const minOriginHalfWidthU = uniform(FIREBAT.minOriginHalfWidth)
    const axisU = uniform(new T.Vector2())
    const secondsU = uniform(0)

    this.uniforms = {
      lanes: lanesTex,
      count: countU,
      originRatio: originRatioU,
      minOriginHalfWidth: minOriginHalfWidthU,
      axis: axisU,
      seconds: secondsU,
    }

    const vLaneId = varying(attribute('laneId', 'float'), 'vPushLaneId')
    const vGround = varying(positionLocal.xz, 'vPushGround')

    const shade = Fn(() => {
      const tile = int(round(vLaneId))
      const ground = vGround
      const side = vec2(axisU.y.negate(), axisU.x)
      const px = clamp(length(fwidth(ground)).mul(0.62), 0.38, 2.5)
      const edge = float(-1e6).toVar()
      const arrow = float(0.0).toVar()
      const tail = float(0.0).toVar()
      const haze = float(0.0).toVar()
      const shadow = float(0.0).toVar()
      const sweep = fract(secondsU.mul(0.92))
      const pulse = float(0.62).add(sin(sweep.mul(3.14159)).mul(0.38))
      const nose = float(0.0).toVar()
      const rim = float(0.0).toVar()
      const along = float(0.0).toVar()
      const across = float(0.0).toVar()
      const owner = int(-1).toVar()

      Loop(countU, ({i}) => {
        const lane = lanesTex.load(ivec2(i, 0))
        const delta = ground.sub(lane.xy)
        const x = dot(delta, axisU)
        const y = dot(delta, side)
        const a = abs(y)
        const u = x.div(lane.z)
        const w = mix(max(minOriginHalfWidthU, lane.w.mul(originRatioU)), lane.w, u)
        const inside = min(min(x, lane.z.sub(x)), w.sub(a))
        If(inside.lessThan(px.negate()), () => { Continue() })
        If(inside.greaterThan(edge), () => {
          edge.assign(inside)
          owner.assign(i)
          nose.assign(lane.z.sub(x))
          rim.assign(w.sub(a))
          along.assign(x)
          across.assign(y)
        })
        const shaft = x.sub(51.0).sub(sweep.mul(41.0)).add(a.mul(0.78))
        const mark = max(ink(shaft, float(2.0), px), ink(shaft.add(7.0), float(1.35), px).mul(0.78))
        arrow.assign(max(arrow, mark.mul(float(1.0).sub(smoothstep(7.0, 9.0, a))).mul(pulse)))
        shadow.assign(max(shadow, ink(shaft.add(3.0), float(7.0), float(3.0)).mul(float(1.0).sub(smoothstep(7.0, 11.0, a))).mul(pulse)))
        tail.assign(max(tail, ink(y, float(1.05), px).mul(smoothstep(23.0, 37.0, x)).mul(float(1.0).sub(smoothstep(42.0, 57.0, x)))))
        const flame = sin(y.mul(0.74).add(sin(x.mul(0.11).sub(secondsU.mul(6.0)).add(y.mul(0.3)))).add(secondsU.mul(2.0))).mul(0.5).add(0.5)
        const flow = fract(x.mul(0.018).sub(secondsU.mul(0.85)).add(flame.mul(0.18)))
        haze.assign(max(haze, smoothstep(0.0, 0.4, u).mul(float(1.0).sub(smoothstep(0.6, 1.0, u)))
          .mul(max(0.0, float(1.0).sub(a.div(max(1.0, w))))).mul(float(0.25).add(flame.mul(0.75))).mul(flow)))
      })

      If(owner.notEqual(tile).or(edge.lessThanEqual(0.0)), () => { Discard() })

      const border = float(1.0).sub(smoothstep(px.mul(3.25), px.mul(4.85), edge))
      const ruler = ink(mod(along.add(8.0), 16.0).sub(8.0), px.mul(1.05), px.mul(0.72))
      const tick = ruler.mul(float(1.0).sub(smoothstep(px.mul(5.0), px.mul(7.0), edge))).mul(step(20.0, along))
      const strip = ink(edge.sub(px.mul(2.05)), px.mul(1.03), px.mul(0.82))
      const segment = max(smoothstep(2.5, 4.5, mod(along, 16.0)), step(nose, 8.0))
      const corner = float(1.0).sub(smoothstep(6.0, 8.0, rim)).mul(float(1.0).sub(smoothstep(11.0, 13.0, nose)))
      const end = float(1.0).sub(smoothstep(px.mul(3.0), px.mul(4.5), nose)).mul(max(0.25, float(1.0).sub(smoothstep(3.0, 5.0, abs(across)))))
      const accent = max(corner, end)
      const line = max(strip.mul(segment), tick)

      const col = mix(vec3(0.035, 0.31, 0.58), vec3(0.13, 0.78, 0.96), haze).toVar()
      col.assign(mix(col, vec3(0.026, 0.115, 0.175), border))
      col.assign(mix(col, vec3(0.48, 0.91, 1.0), line))
      col.assign(mix(col, vec3(1.0, 0.74, 0.32), accent.mul(max(strip, ink(nose.sub(px.mul(2.0)), px.mul(1.4), px.mul(0.65))))))
      const signal = max(arrow, tail.mul(0.67))
      col.assign(mix(col, vec3(0.025, 0.19, 0.28), shadow.mul(0.76)))
      col.assign(mix(col, vec3(0.91, 1.0, 1.0), signal))
      const alpha = max(float(0.37).add(haze.mul(0.4)), max(border.mul(0.96), max(line, max(shadow.mul(0.7), signal))))
      return vec4(col, alpha.mul(smoothstep(0.0, px.mul(0.85), edge)))
    })

    const out = shade()
    const material = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    })
    material.colorNode = out.rgb
    material.opacityNode = out.a

    this.mesh=new T.Mesh(new T.BufferGeometry(),material)
    this.mesh.name='firebat.push-preview'
    this.mesh.renderOrder=RENDER_ORDER.GROUND_GUIDE
    this.mesh.visible=this.mesh.frustumCulled=false
    scene.add(this.mesh)
  }
  reserve(count) {
    const tex=this.uniforms.lanes
    if(this.capacity>=count && tex.value && tex.value.image.width>=count) return
    const capacity=T.MathUtils.ceilPowerOfTwo(count)
    tex.value?.dispose()
    const next=new T.DataTexture(new Float32Array(capacity*4),capacity,1,T.RGBAFormat,T.FloatType)
    next.minFilter=next.magFilter=T.NearestFilter
    tex.value=next
    this.mesh.geometry.dispose()
    this.mesh.geometry=sheet(capacity)
    this.capacity=capacity
  }
  draw(selection,cursor,time,heightAt,viewerTeam=0) {
    const aim=pushLanes(selection,cursor,viewerTeam)
    this.mesh.visible=!!aim
    if(!aim) return
    const {yaw,lanes}=aim,c=Math.cos(yaw),s=Math.sin(yaw)
    this.reserve(lanes.length)
    const {uniforms,mesh}=this
    uniforms.axis.value.set(c,s)
    uniforms.count.value=lanes.length
    uniforms.seconds.value=time
    const texture=uniforms.lanes.value
    const positions=mesh.geometry.attributes.position
    let k=0
    lanes.forEach(({x,y,reach,halfWidth},index)=>{
      texture.image.data.set([x,y,reach,halfWidth],4*index)
      for(let j=0;j<=rows;j++) for(let i=0;i<=columns;i++) {
        const f=i/columns*reach,l=(2*j/rows-1)*halfWidth
        const X=x+c*f-s*l,Z=y+s*f+c*l
        positions.setXYZ(k++,X,1.45+(heightAt?.(X,Z)??0),Z)
      }
    })
    positions.needsUpdate=texture.needsUpdate=true
    mesh.geometry.setDrawRange(0,lanes.length*columns*rows*6)
  }
  dispose() {
    this.uniforms.lanes.value?.dispose()
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
