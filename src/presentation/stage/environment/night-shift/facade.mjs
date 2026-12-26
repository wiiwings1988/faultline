import * as T from 'three'
import {MeshBasicNodeMaterial, MeshStandardNodeMaterial} from 'three/webgpu'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// Reference the actual door at v=-43.125 and the oblique personnel entry.
// The fixture lenses, shadow-casting light, rain tint and reflection agree.
export const facadeLamps = [
  {x:-54.8, y:22.65, z:-33.4, color:0xffbb76, power:1.37},
  {x:-70.4, y:19, z:35.6, color:0xff9859, power:.83},
  {x:-16.8, y:29, z:-9.94, color:0xffca88, power:1.16},
]

const dark = 0x25282a, iron = 0x434c52, lip = 0x8a8981, brass = 0xb0783e
const rust = 0x75402d, oxide = 0x9c5032
const up = new T.Vector3(0,1,0)

export function buildFacade({suspended = true} = {}) {
  const lamps = suspended ? facadeLamps : facadeLamps.slice(0,2)
  const windows = []
  const root = new T.Group()
  root.name = 'night-shift.cast-house'
  const parts = [], lit = []
  const tint = new T.Color(), patina = new T.Color(0x74381e)
  // Age exposed edges more heavily than recessed panes and the shaded soffit.
  function add(g, color, glow=0) {
    const {position,normal} = g.attributes
    const colors = new Float32Array(position.count*3)
    for (let i=0; i<position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
      const stain = Math.sin(x*7.9+z*4.05)*Math.cos(z*1.82+y*3.7)
      tint.setHex(color)
      if (glow) tint.multiplyScalar(glow*(.87+.11*stain))
      else tint.lerp(patina,Math.max(0,stain-.23)*.77).multiplyScalar(.83+.17*normal.getY(i)+.16*stain)
      tint.toArray(colors,i*3)
    }
    g.setAttribute('color',new T.BufferAttribute(colors,3))
    ;(glow ? lit : parts).push(g)
  }
  function plate(x,y,z,w,h,d,color,yaw=0,glow=0) {
    add(new T.BoxGeometry(w,h,d).rotateY(yaw).translate(x,y,z),color,glow)
  }
  function rod(a,b,r,color,glow=0) {
    const start = new T.Vector3(...a)
    const axis = new T.Vector3(...b).sub(start)
    const center = start.addScaledVector(axis,.5)
    const g = new T.CylinderGeometry(r,r,axis.length(),10)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,axis.normalize()))
    add(g.translate(center.x,center.y,center.z),color,glow)
  }
  function tube(points,r,color) {
    const curve = new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)))
    add(new T.TubeGeometry(curve,24,r,7),color)
  }

  // The existing shutter vents are recessed 2.52 units from the hull plane.
  // Seat each glazed box between two ribs, leaving the original lower louvers.
  function windowBay(z,heat) {
    windows.push({x:-64.73,y:15.6,z,heat})
    plate(-65.32,15.65,z,1.06,8.85,19.8,dark)
    plate(-64.6,11.15,z,2,.62,20.3,lip)
    plate(-64.72,20.07,z,2.4,.65,20.5,iron)
    plate(-63.57,19.89,z,.28,.52,20.6,rust)
    for (let i=0; i<8; i++) {
      const v=z+(i-3.5)*2.29
      for (let j=0; j<3; j++) {
        const grain = Math.sin(i*7.14+j*2.08+z)
        const intensity = heat*(.67+.24*grain+.17*j)*(i===2||i===6?.44:1)
        plate(-64.73,13.06+j*2.54,v,.18,2.24,2.05,grain>.43?0xffce89:0xff984a,0,intensity)
      }
      if (i%2===0) plate(-64.46,15.6,v-1.14,.68,8.14,.32,iron)
    }
    for (const i of [-1,1]) plate(-64.44,15.55,z+i*9.4,.72,8.38,.56,lip)
    for (let i=0; i<3; i++) rod([-64.13,12.05+i*.66,z-9.4],[-64.13,12.05+i*.66,z+9.4],.09,dark)
    // Diagonal guarding on alternate panels.
    rod([-64.16,12.28,z-9.12],[-64.16,19.38,z-4.58],.14,iron)
    rod([-64.16,12.28,z+4.58],[-64.16,19.38,z+9.12],.14,iron)
  }
  windowBay(-17.875,1.45)
  windowBay(7.375,.56)

  // Rain hood over the large door. Narrow raised seams, a gutter and braces
  // follow the old ribs, without adding a column in the movement lane.
  const gate = -43.125
  plate(-62.05,21.42,gate,7.85,.54,21.6,dark)
  plate(-61.98,21.76,gate,7.75,.19,21.46,iron)
  for (let k=-5; k<=5; k++) plate(-61.98,21.95,gate+k*2.04,7.77,.26,.14,lip)
  plate(-58.09,21.41,gate,.52,.97,21.84,rust)
  rod([-57.79,21.08,gate-10.92],[-57.79,21.08,gate+10.92],.18,brass)
  for (const sign of [-1,1]) {
    const z = gate+sign*9.99
    plate(-63.73,18.1,z,1.02,6.76,1.24,iron)
    rod([-63.5,15.26,z],[-58.45,21.15,z],.28,lip)
    plate(-63.05,16.7,z,.72,.62,1.51,brass)
    plate(-63.18,20.73,gate+sign*3.06,1.57,.92,6.13,dark)
    plate(-62.32,20.54,gate+sign*3.06,.21,.39,5.7,0xffc47d,0,2.65)
  }
  const key = facadeLamps[0]
  rod([-64.2,25.8,key.z],[key.x,25.8,key.z],.36,iron)
  rod([-64,22.2,key.z],[key.x-1.1,25.8,key.z],.22,lip)
  tube([[-64.7,26.7,key.z],[key.x-4.4,26.25,key.z+.3],[key.x,26.38,key.z],[key.x,24,key.z]],.13,dark)
  const side = facadeLamps[1]
  rod([-75.3,22.44,30.7],[side.x,22.44,side.z],.43,iron)
  rod([-75.3,19,30.7],[side.x-.48,22.44,side.z-.48],.21,brass)
  if (suspended) {
    // Catenary from the cast house insulator to the well mast. The load is
    // carried by a clamp at the junction of the two independently sagging runs.
    const center = facadeLamps[2]
    const clamp = [center.x,center.y+3.36,center.z]
    rod([70.45,26,27.5],[70.45,42,27.5],.39,iron)
    rod([70.45,38,27.5],[70.45,42,27.5],.64,brass)
    for(const end of [[-64.9,36,-30.5],[70.45,41.5,27.5]]) {
      for(const k of [0,1]) {
        const points = Array.from({length:17},(_,i)=>{
          const f = i/16
          const p = clamp.map((a,j)=>a+(end[j]-a)*f)
          p[1] -= (1.55+k*1.34)*4*f*(1-f)+.32*k
          p[2] += k*.33
          return p
        })
        tube(points,k?.068:.14,dark)
        if(k)for(const i of [1,2,14,15])rod(points[i],[points[i][0],points[i][1]+.33+1.34*4*i/16*(1-i/16),points[i][2]-.33],.088,brass)
      }
    }
    plate(center.x,center.y+3.23,center.z,2.15,.84,.97,lip,-.4)
    add(new T.CylinderGeometry(1.12,2.38,.91,12).translate(center.x,center.y+1.61,center.z),iron)
  }
  for (const {x,y,z} of lamps) {
    rod([x,y+.8,z],[x,y+3.54,z],.25,iron)
    add(new T.CylinderGeometry(.72,1.73,.94,12).translate(x,y+1.44,z),rust)
    rod([x,y+.89,z],[x,y+1.04,z],1.81,brass)
    rod([x,y-1.13,z],[x,y+.89,z],1.02,0xffc07a,4.8)
    for (let i=0; i<6; i++) {
      const a = Math.PI*i/3, X = x+1.14*Math.cos(a), Z = z+1.14*Math.sin(a)
      rod([X,y-1.11,Z],[X,y+.92,Z],.072,dark)
    }
    rod([x,y-1.17,z],[x,y-.95,z],1.24,dark)
  }

  // A returned copper line, flanged drain, awning cable and ceramic standoffs.
  tube([[-68.4,28,-77],[-65.4,28,-77],[-63.92,26.5,-77],[-63.92,24.2,-75],[-63.92,24.2,-61],
    [-63.92,22,-59],[-63.92,7,-59],[-64.36,5.9,-59],[-66.2,5.9,-59]],.62,oxide)
  for (const y of [7.9,12.7,19.9]) {
    rod([-63.92,y,-59],[-63.92,y+.62,-59],.85,iron)
    rod([-63.92,y+.52,-59],[-63.92,y+.66,-59],.89,lip)
  }
  const posts = [19.96,-5.25,-30.5,-55.75,-81]
  for (const [i,z] of posts.entries()) {
    const h = i===2?36.7:31.6
    plate(-64.9,27.52,z,1.86,1.48,1.95,iron)
    rod([-64.9,27.7,z],[-64.9,h,z],.32,lip)
    for (const dy of [-1,-.59,-.18]) rod([-64.9,h+dy,z],[-64.9,h+dy+.22,z],.63,brass)
    if (!i) continue
    const from = posts[i-1], base = i===3?36.7:31.6
    for (let k=0; k<2; k++) {
      const points = Array.from({length:9},(_,j)=>{
        const f=j/8
        return [-64.9+.56*Math.sin(f*Math.PI),base+(h-base)*f-.31-k*.67-(2.4+k*.81)*4*f*(1-f),from+(z-from)*f]
      })
      tube(points,k?.098:.13,dark)
    }
  }
  function batch(name, geometries, material, solid) {
    const merged = mergeGeometries(geometries)
    for (const part of geometries) part.dispose()
    const mesh = new T.Mesh(merged,material)
    mesh.name = name
    mesh.castShadow = mesh.receiveShadow = solid
    root.add(mesh)
  }
  batch('cast-house.steel',parts,new MeshStandardNodeMaterial({
    vertexColors:true,metalness:.55,roughness:.36,
  }),true)
  batch('cast-house.glass',lit,new MeshBasicNodeMaterial({vertexColors:true}),false)
  return {
    root, lamps, windows,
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
