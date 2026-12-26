import * as T from 'three'
import {MeshBasicNodeMaterial, MeshStandardNodeMaterial} from 'three/webgpu'
import {float, mix, positionLocal, smoothstep, vec2, vec3, vec4} from 'three/tsl'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {envNoise21Tsl} from '../tsl-material.mjs'

// A stayed steam-loading arm on the far side of the roll-up door. The only
// anchors are on the original foundry wall and roof. The far end is suspended.
const tar = 0x242725, iron = 0x495455, zinc = 0x84918e, rim = 0xa09d8f
const brick = 0x8e4a32, copper = 0x995433, ochre = 0xca924a
const up = new T.Vector3(0,1,0)
const span = 70, pitch = span / 7, half = 2.28

function patinatedIron() {
  const mat = new MeshStandardNodeMaterial({vertexColors:true})
  const p = positionLocal
  const rust = envNoise21Tsl(vec2(p.x.add(p.z.mul(1.13)).mul(.72),p.y.mul(.21)))
  const scale = envNoise21Tsl(vec2(p.x.sub(p.y.mul(.67)),p.y.add(p.z)).mul(2.3))
  const loss = smoothstep(.54,.83,rust.mul(.64).add(scale.mul(.36)))
  const worn = mix(vec3(1),vec3(1.14,.54,.27),loss)
  mat.colorNode = vec4(worn.mul(float(.78).add(scale.mul(.47))),1)
  mat.metalnessNode = mix(.59,.17,loss)
  mat.roughnessNode = float(.28).add(scale.mul(.13)).add(loss.mul(.31))
  return mat
}

export function buildConduit() {
  const root = new T.Group()
  root.name = 'night-shift.steam-arm'
  root.position.set(-63.45,0,-58.65)
  root.rotation.y = .174
  const steel = [], glass = []
  function paint(g,color,energy=0) {
    const {position,normal} = g.attributes
    const colors = new Float32Array(position.count*3)
    const shade = new T.Color(color)
    for (let i=0;i<position.count;i++) {
      const k = energy || (.83+.17*normal.getY(i))
      colors.set([shade.r*k,shade.g*k,shade.b*k],i*3)
    }
    g.setAttribute('color',new T.BufferAttribute(colors,3))
    if (energy) glass.push(g)
    else steel.push(g)
  }
  function plate(x,y,z,w,h,d,c,tilt=0) {
    paint(new T.BoxGeometry(w,h,d).rotateZ(tilt).translate(x,y,z),c)
  }
  function rod(a,b,r,c,n=7,energy=0) {
    const start = new T.Vector3(...a)
    const axis = new T.Vector3(...b).sub(start)
    const midpoint = start.addScaledVector(axis,.5)
    const g = new T.CylinderGeometry(r,r,axis.length(),n)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,axis.normalize()))
    paint(g.translate(midpoint.x,midpoint.y,midpoint.z),c,energy)
  }
  function cable(points,r,c) {
    const curve = new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)))
    paint(new T.TubeGeometry(curve,24,r,7),c)
  }
  function flange(x,y,z,r) {
    for (const s of [-1,1]) rod([x,y,z],[x+s*.36,y,z],r,tar,12)
    rod([x-.08,y,z],[x+.08,y,z],r+.052,zinc,12)
  }
  function marker(x,y,z,c) {
    rod([x,y-.27,z],[x,y+.13,z],.69,iron,8)
    rod([x,y+.12,z],[x,y+1.38,z],.43,c,10,2.45)
    rod([x,y+1.38,z],[x,y+1.56,z],.53,tar,8)
  }

  // The tiebacks terminate on a clear strip ahead of the last tank. Leave
  // the parapet drains and porcelain insulators on either side of this mast.
  for (const s of [-1,1]) {
    const z = s*half
    plate(-1.62,16.9,z,3.58,12.2,1.52,iron)
    plate(.11,15.8,z,.52,8.92,1.21,brick)
    rod([0,11.05,z],[10,20.22,z],.58,iron)
    rod([0,16,z],[5.44,16,z],.29,zinc)
    rod([0,20.2,z],[0,42,z*.64],.63,iron)
    for (const h of [20.3,27.52,35.6,41.6]) {
      const v = z*(1-.36*(h-20.2)/21.8)
      rod([0,h-.36,v],[0,h+.36,v],.81,h>35 ? brick : tar,9)
    }
    for (const station of [30,60]) {
      rod([0,41.7,z*.64],[station,26,z],station===30?.15:.21,zinc)
      rod([station-3,26+3*15.7/station,z*.98],[station,26,z],.34,tar)
      plate(station,26,z,1.54,1.25,.69,iron)
    }
    const anchor = [-12,26.52,-20+z]
    plate(anchor[0],26.72,anchor[2],2.54,1.72,2.36,iron)
    rod(anchor,[0,41.7,z*.64],.28,zinc)
  }
  for (const h of [28,34,41.8]) plate(0,h,0,1.24,.87,4.91,iron)
  marker(0,42.42,0,0xfe4b25)

  // Double chords with open Warren webs. Only the lower cross-ties carry
  // the two pressurised lines, avoiding a solid roof over the far approach.
  for (const s of [-1,1]) {
    const z = s*half
    for (const y of [20,25.8]) {
      plate(35,y,z,71,.64,.56,y===20 ? iron : brick)
      plate(35,y+.34,z,71,.15,.91,zinc)
    }
    for (let i=0;i<7;i++) {
      const x = i*pitch
      rod([x,i%2?25.8:20,z],[x+pitch,i%2?20:25.8,z],.31,i%3?iron:brick)
      if (i%2===0) plate(x+pitch*.5,20.17,z+.32*s,2.6,.46,.085,ochre)
    }
  }
  for (let i=0;i<=7;i++) {
    const x = i*pitch
    plate(x,20.18,0,.79,.81,5.45,iron)
    for (const z of [-half,half]) {
      rod([x,20,z],[x,25.8,z],.25,iron)
      plate(x,20.26,z,1.11,1.51,.93,brick)
      rod([x,20.26,z+.46],[x,20.26,z+.66],.22,rim,6)
    }
    if (i%2===0) rod([x,25.8,-half],[x,25.8,half],.23,iron)
    if (i<7) {
      rod([x,20,-half],[x+pitch,20,half],.19,iron)
      flange(x+6.23,21.56,-.77,1.13)
      flange(x+4.55,21.15,1.11,.77)
    }
  }
  for (const [y,z,r,c] of [[21.56,-.77,.92,copper],[21.15,1.11,.53,zinc]]) {
    rod([-4.62,y,z],[69,y,z],r,c,14)
    flange(.69,y,z,r+.33)
  }
  for (const [x,len,sag] of [[0,20,2.74],[20,30,4.62],[50,20,3.2]]) {
    const knots = Array.from({length:9},(_,i)=>{
      const f=i/8
      return [x+len*f,20-sag*4*f*(1-f),2.83+.39*Math.sin(Math.PI*f)]
    })
    cable(knots,.165,tar)
    for (const u of [x,x+len]) plate(u,19.91,2.73,.64,1.36,.55,zinc)
  }
  // Retracted transfer head, with a closed manifold, recessed hot slots,
  // a wheel valve and a downward-facing hose coupling.
  plate(68.51,22.87,0,4.73,5.53,5.64,iron)
  plate(68.51,25.84,0,5.08,.54,6.09,zinc)
  plate(70.93,22.92,0,.28,4.72,4.67,tar)
  for (const z of [-1.77,1.77]) {
    rod([70.94,22.86,z],[71.38,22.86,z],.84,brick,10)
    rod([71.35,22.86,z],[71.53,22.86,z],.54,iron,8)
    marker(68.48,26.36,z,0xff7627)
  }
  for (const x of [67.2,68.48,69.76]) {
    plate(x,23.18,2.89,.81,2.56,.21,tar)
    rod([x,22.34,3.01],[x,24.01,3.01],.135,0xffb765,7,1.54)
  }
  rod([68.57,20.14,0],[68.57,17.12,0],1.16,brick,12)
  rod([68.57,17.64,0],[68.57,18.23,0],1.51,iron,12)
  rod([68.57,16.81,0],[68.57,17.16,0],1.36,tar,12)
  const hub=[64.5,22.52,3.25]
  rod([64.5,22.52,-.77],hub,.28,zinc)
  paint(new T.TorusGeometry(1.47,.21,6,16).translate(...hub),brick)
  for (let i=0;i<4;i++) {
    const a=i*Math.PI/2
    rod(hub,[64.5+1.47*Math.cos(a),22.52+1.47*Math.sin(a),3.25],.098,brick)
  }
  for (const x of [20,50]) {
    plate(x,19.49,-.79,2.89,.49,1.6,tar)
    rod([x-1.03,19.13,-.28],[x+1.03,19.13,-.28],.19,0xffae63,7,1.66)
  }
  function batch(name,parts,material) {
    const mesh = new T.Mesh(mergeGeometries(parts),material)
    mesh.name = name
    mesh.castShadow = mesh.receiveShadow = parts===steel
    root.add(mesh)
    for (const part of parts) part.dispose()
    parts.length = 0
  }
  batch('conduit.truss',steel,patinatedIron())
  batch('conduit.markers',glass,new MeshBasicNodeMaterial({vertexColors:true}))
  return {
    root,
    dispose() {
      root.removeFromParent()
      for (const mesh of root.children) {
        mesh.material.dispose()
        mesh.geometry.dispose()
      }
      root.clear()
    },
  }
}
