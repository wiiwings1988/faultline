import * as T from 'three'
import {MeshBasicNodeMaterial, MeshStandardNodeMaterial} from 'three/webgpu'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// lab.road coordinates. Only the high lamp arm overhangs the walking surface.
export const pitLamps = [{x:64, y:23.5, z:27.5, color:0x99deff, power:0.65}]

const black = 0x253138, iron = 0x51616a, steel = 0x97a4a4, ochre = 0xad6e2d, oxide = 0x874127
const up = new T.Vector3(0,1,0)
const point = a => new T.Vector3(...a)

// Bake the small parts into one opaque metal batch, and one batch per lens
// colour. Vary cast and worn faces in place, without per-part textures.
function fittings() {
  const metal = [], glass = [], markers = []
  const rust = new T.Color(oxide), tint = new T.Color()
  function paint(g, finish) {
    if (finish === glass || finish === markers) {
      finish.push(g)
      return
    }
    const {position,normal} = g.attributes
    const colors = new Float32Array(3 * position.count)
    for (let i=0; i<position.count; i++) {
      const x=position.getX(i), y=position.getY(i), z=position.getZ(i)
      const grain=Math.sin(7.3*x + 4.2*z + y) * Math.sin(8.1*y + 2.4*z)
      const wear=Math.max(0, grain - 0.31) * (y<1 ? 0.87 : 0.41)
      tint.setHex(finish).lerp(rust,wear)
        .multiplyScalar(0.9 + 0.18*normal.getY(i) + 0.18*grain).toArray(colors,3*i)
    }
    g.setAttribute('color',new T.BufferAttribute(colors,3))
    metal.push(g)
  }
  function rod(a,b,r,finish,n=8) {
    const start=point(a), axis=point(b).sub(start)
    const center=start.addScaledVector(axis,0.5)
    const g=new T.CylinderGeometry(r,r,axis.length(),n)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,axis.normalize()))
    paint(g.translate(center.x,center.y,center.z),finish)
  }
  function box(x,y,z,w,h,d,finish) {
    paint(new T.BoxGeometry(w,h,d).translate(x,y,z),finish)
  }
  function cable(points,r,finish) {
    const path = new T.CatmullRomCurve3(points.map(point))
    paint(new T.TubeGeometry(path,16,r,6),finish)
  }
  function assemble() {
    const root=new T.Group()
    root.name='night.pit'
    function batch(name,geometries,material) {
      const mesh = new T.Mesh(mergeGeometries(geometries),material)
      mesh.name = name
      mesh.castShadow = mesh.receiveShadow = geometries===metal
      root.add(mesh)
      for (const g of geometries) g.dispose()
      geometries.length=0
    }
    batch('pit.ironwork',metal,new MeshStandardNodeMaterial({
      vertexColors:true,metalness:0.52,roughness:0.37,
    }))
    batch('pit.floodlight',glass,new MeshBasicNodeMaterial({
      color:new T.Color(pitLamps[0].color).multiplyScalar(3.6),
    }))
    batch('pit.beacons',markers,new MeshBasicNodeMaterial({
      color:new T.Color(0xff6731).multiplyScalar(1.45),
    }))
    return {
      root, lamps:pitLamps,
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
  return {paint,rod,box,cable,markers,glass,assemble}
}

// The original shaft is open between x=68..120, z=-21..41. Clamp the
// equipment to the upper structural belt at y=-2.46, inside the cut-out.
function wallSeat({rod,box},z) {
  box(69.55,-2.43,z,1.2,1.58,4.4,black)
  box(70.44,0.08,z,4.3,0.72,4.4,iron)
  for (const side of [-1,1]) {
    const dz=z+1.62*side
    rod([69.7,-2.5,dz],[72.2,-0.17,dz],0.37,oxide)
    rod([69.65,-2.47,dz],[69.65,-0.17,dz],0.34,steel)
    for (const x of [69.2,71.7]) rod([x,0.42,dz],[x,0.76,dz],0.25,steel,6)
  }
}

function mast(kit) {
  const {rod,box,cable,glass}=kit
  const {x,y,z}=pitLamps[0]
  wallSeat(kit,z)
  const post=70.45
  function collar(a,b,r,c) {rod([post,a,z],[post,b,z],r,c,12)}
  collar(0.43,1.18,1.47,black)
  collar(1.16,6.4,1.01,iron)
  collar(6.37,26.65,0.53,steel)
  for (const h of [1.25,5.15,6.3]) collar(h,h+0.46,1.13,ochre)
  for (const h of [7,15,21.1,25.4,26.5]) collar(h,h+0.45,0.79,black)
  box(post+0.93,3.44,z,1.75,2.95,2.06,black)
  box(post+1.86,3.44,z,0.18,2.62,1.86,iron)
  for (let i=0; i<3; i++) box(post+2,3.57+i*0.31,z,0.19,0.13,1.22,steel)
  rod([post,26,z],[x,26,z],0.43,iron)
  rod([post,21.45,z],[x+1.53,26,z],0.24,ochre)
  cable([[post+0.88,4.85,z],[post+0.9,15,z],[post+0.7,25.8,z],
    [post,27.13,z],[x+2.25,26.6,z],[x,26,z]],0.13,black)
  rod([x,26,z],[x,y+1.05,z],0.32,black)
  // Finned housing, pendant lens and a wire cage over the glass.
  box(x,y+1.01,z,2.66,0.92,3.61,iron)
  for (let i=-2;i<=2;i++) box(x,y+1.47,z+i*0.57,2.08,0.33,0.18,black)
  box(x,y+0.59,z,2.89,0.22,3.83,steel)
  box(x,y,z,2.38,1.01,3.3,glass)
  box(x,y-0.54,z,2.55,0.14,3.42,black)
  for (const dx of [-1.18,1.18]) {
    for (const dz of [-1.65,0,1.65]) box(x+dx,y,z+dz,0.14,1.09,0.14,black)
  }
}

// A second, smaller wall hoist. Its two chain runs lie at z=-8,
// clear of the existing yellow jib (z >= -1.48) and lower catwalk.
function hoist(kit) {
  const {rod,box,paint,cable}=kit
  const z=-8
  wallSeat(kit,z)
  rod([70.4,0.42,z],[70.4,2,z],1.56,iron,12)
  rod([70.4,2,z],[70.4,12.35,z],0.95,oxide)
  for (const h of [2.12,4,10.26,12.21]) rod([70.4,h,z],[70.4,h+0.51,z],1.13,steel)
  const cx=81.5, cy=10.62, r=2.08
  for (const s of [-1,1]) {
    const dz=z+s*0.97
    box(75.85,cy,dz,12.51,0.98,0.46,ochre)
    box(75.85,cy+0.48,dz,12.59,0.18,0.56,steel)
    rod([70.4,4.15,dz],[77.84,cy,dz],0.33,iron)
    const rim = new T.TorusGeometry(r,0.27,6,20)
    paint(rim.translate(cx,cy,z+s*0.33),oxide)
    for (let i=0;i<6;i++) {
      const a=i*Math.PI/3
      rod([cx,cy,z+s*0.33],[cx+r*Math.cos(a),cy+r*Math.sin(a),z+s*0.33],0.15,iron)
    }
    rod([cx,cy,z+s*1.14],[cx,cy,z+s*1.48],0.43,steel,6)
  }
  rod([cx,cy,z-1.28],[cx,cy,z+1.28],0.72,black)
  paint(new T.TorusGeometry(r,0.16,5,16,Math.PI).translate(cx,cy,z),steel)
  for (const s of [-1,1]) {
    const count=s>0 ? 22 : 13
    for (let i=0;i<count;i++) {
      const link=new T.TorusGeometry(0.4,0.105,5,10)
      link.scale(0.82,1.47,1).rotateY(i%2 ? Math.PI/2 : 0)
      paint(link.translate(cx+r*s,cy-i*0.96,z),i%5===2 ? oxide : steel)
    }
    const bottom=cy-count*0.96
    box(cx+r*s,bottom,z,1.31,1.47,1.11,ochre)
    box(cx+r*s,bottom,z,1.35,0.3,1.16,black)
    if (s>0) cable([[cx+r,bottom-0.6,z],[cx+r,bottom-1.6,z],
      [cx+r+0.9,bottom-1.88,z],[cx+r+1.3,bottom-1.06,z]],0.21,steel)
  }
}

function fencing({rod,box,cable,markers}) {
  // Recess the posts just behind the flange. Brackets reach the inner
  // face of the top belt. The low chain leaves the pit readable from +Z.
  function post(x,z,signal) {
    box(x,-1.17,z,1.22,2.95,1.22,black)
    rod([x,0,z],[x,4.38,z],0.24,iron)
    rod([x,0.16,z],[x,0.84,z],0.45,oxide)
    rod([x,3.77,z],[x,4.36,z],0.33,steel)
    if (signal) {
      rod([x,4.36,z],[x,4.75,z],0.55,black)
      rod([x,4.75,z],[x,5.79,z],0.4,markers)
      rod([x,5.79,z],[x,6,z],0.5,iron)
    }
  }
  function rail(points,loose=false) {
    points.forEach(([x,z],i)=>{
      post(x,z,i===0 || i===points.length-1)
      if (!i) return
      const [px,pz]=points[i-1]
      if (loose) {
        cable([[px,4,pz],[(px+x)*0.5,2.28,(pz+z)*0.5],[x,4,z]],0.14,steel)
      } else {
        for (const h of [1.82,4.1]) rod([px,h,pz],[x,h,z],0.18,h>3 ? ochre : iron)
      }
    })
  }
  rail([[69.15,-3.6],[69.15,5.2],[69.15,14],[69.15,22.8]])
  rail([[78,-19.85],[89,-19.85],[100,-19.85],[110,-19.85],[118.85,-11],
    [118.85,0],[118.85,10],[118.85,20.5],[118.85,31]])
  rail([[78,39.85],[94,39.85],[110,39.85]],true)
}

export function buildPit() {
  const kit=fittings()
  mast(kit)
  hoist(kit)
  fencing(kit)
  return kit.assemble()
}
