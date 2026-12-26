import * as T from 'three'
import {MeshBasicNodeMaterial, MeshStandardNodeMaterial} from 'three/webgpu'
import {float, mix, positionLocal, smoothstep, vec2, vec3, vec4} from 'three/tsl'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {envNoise21Tsl} from '../tsl-material.mjs'

const up = new T.Vector3(0,1,0)

// Rain streaks follow gravity on the skin of the stack. Broken scale and
// worn-through patches share one local field across the welded components.
function plateMaterial() {
  const mat = new MeshStandardNodeMaterial({vertexColors:true})
  const p = positionLocal
  const q = vec2(p.x.add(p.z.mul(.68)),p.y.add(p.x.mul(.39)).sub(p.z.mul(.7)))
  const run = envNoise21Tsl(vec2(p.x.sub(p.z.mul(.75)).mul(1.7),p.y.mul(.115)))
  const spot = envNoise21Tsl(q.mul(.56))
  const grit = envNoise21Tsl(q.mul(4.26))
  const patina = smoothstep(.53,.84,run.mul(.36).add(spot.mul(.41)).add(grit.mul(.23)))
  const stain = mix(vec3(1),vec3(1.34,.51,.26),patina)
  const fleck = smoothstep(.79,.91,grit)
  mat.colorNode = vec4(stain.mul(float(.58).add(grit.mul(.55)).add(fleck.mul(.75))),1)
  mat.roughnessNode = float(.27).add(patina.mul(.32)).add(spot.mul(.12))
  mat.metalnessNode = mix(.57,.19,patina)
  return mat
}

export function steelBuilder(id, baseY=0) {
  const steel = [], lamps = []
  function add(g,color,energy=0) {
    const {normal,position} = g.attributes
    const tint = new T.Color(color)
    const rgb = new Float32Array(position.count*3)
    for (let i=0;i<position.count;i++) {
      const gain = energy || (.88+.17*normal.getY(i))*T.MathUtils.lerp(.56,1,
        T.MathUtils.smoothstep(position.getY(i),baseY,baseY+4))
      rgb.set([tint.r*gain,tint.g*gain,tint.b*gain],3*i)
    }
    g.setAttribute('color',new T.BufferAttribute(rgb,3))
    if (energy) lamps.push(g)
    else steel.push(g)
  }
  function bar(x,y,z,width,height,depth,color,slope=0,energy=0) {
    add(new T.BoxGeometry(width,height,depth).rotateZ(slope).translate(x,y,z),color,energy)
  }
  function rod(a,b,r,color,n=7) {
    const start = new T.Vector3(...a)
    const d = new T.Vector3(...b).sub(start)
    const center = start.addScaledVector(d,.5)
    const tube = new T.CylinderGeometry(r,r,d.length(),n)
    tube.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,d.normalize()))
    add(tube.translate(center.x,center.y,center.z),color)
  }
  function pipe(points,r,color) {
    const path = new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)))
    add(new T.TubeGeometry(path,26,r,8),color)
  }
  function assemble() {
    const root = new T.Group()
    root.name = 'night-shift.'+id
    function batch(name,parts,material) {
      const mesh = new T.Mesh(mergeGeometries(parts),material)
      mesh.name = name
      mesh.castShadow = mesh.receiveShadow = parts===steel
      root.add(mesh)
      for (const part of parts) part.dispose()
      parts.length = 0
    }
    batch(id+'.steel',steel,plateMaterial())
    batch(id+'.lights',lamps,new MeshBasicNodeMaterial({vertexColors:true}))
    return {
      root,
      dispose() {
        root.removeFromParent()
        for (const mesh of root.children) {
          mesh.geometry.dispose()
          mesh.material.dispose()
        }
        root.clear()
      },
    }
  }
  return {bar,rod,pipe,add,assemble}
}

