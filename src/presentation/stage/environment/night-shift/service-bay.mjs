import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {float, mix, positionLocal, smoothstep, vec2, vec3, vec4} from 'three/tsl'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

const tar=0x211e1c, seal=0x192023, steel=0x5c6668, lip=0xa89e88, iron=0x433e36
const oxide=0x8d4628, enamel=0xd5c9a6, brass=0xc28742, red=0xb13e1a
const up=new T.Vector3(0,1,0)
const tau=2*Math.PI

function wornMetal(surface) {
  const mat=new MeshStandardNodeMaterial({vertexColors:true,side:T.DoubleSide})
  const p=positionLocal
  const across=p.x.sub(p.z.mul(.81))
  const noise=q=>surface.noiseMap.sample(q.div(256)).level(0).r
  const drip=noise(vec2(across.mul(2),p.y.mul(.16)))
  const fleck=noise(vec2(across,p.y.add(p.z.mul(.46))).mul(3.4))
  const rust=smoothstep(.46,.82,drip.mul(.42).add(fleck.mul(.58)))
  const wet=surface.terrainWet.mul(smoothstep(.18,.71,drip))
  const scale=mix(vec3(.96,.99,1),vec3(1.06,.47,.21),rust)
  mat.colorNode=vec4(scale.mul(float(.69).add(fleck.mul(.61))),1)
  mat.roughnessNode=float(.49).add(rust.mul(.24)).sub(wet.mul(.19))
  mat.metalnessNode=mix(.54,.18,rust)
  return mat
}

// Work in the two wall planes. Horizontal u runs towards the right in the
// field camera, deposit depth d runs from the original wall out to the viewer.
function face(parts,x,z,yaw) {
  const m=new T.Matrix4().makeRotationY(yaw).setPosition(x,0,z)
  function add(g,color) {
    g.applyMatrix4(m)
    const {position,normal}=g.attributes, tint=new T.Color(color)
    const rgb=new Float32Array(position.count*3)
    for(let i=0;i<position.count;i++){
      const k=(.87+.14*normal.getY(i))*(.52+.48*T.MathUtils.smoothstep(position.getY(i),-1.26,3.2))
      rgb.set([tint.r*k,tint.g*k,tint.b*k],i*3)
    }
    g.setAttribute('color',new T.BufferAttribute(rgb,3))
    parts.push(g)
  }
  function plate(u,h,d,w,t,b,color,angle=0) {
    add(new T.BoxGeometry(w,t,b).rotateZ(angle).translate(u,h,d),color)
  }
  function rod(a,b,r,color,n=8) {
    const centre=new T.Vector3(...a)
    const axis=new T.Vector3(...b).sub(centre)
    centre.addScaledVector(axis,.5)
    const g=new T.CylinderGeometry(r,r,axis.length(),n)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,axis.normalize()))
    add(g.translate(centre.x,centre.y,centre.z),color)
  }
  function tube(points,r,color) {
    const path=new T.CatmullRomCurve3(points.map(q=>new T.Vector3(...q)))
    add(new T.TubeGeometry(path,24,r,8),color)
  }
  function disc(u,h,d,r,depth,color,n=20) {
    rod([u,h,d-depth*.5],[u,h,d+depth*.5],r,color,n)
  }
  function wheel(u,h,d,r) {
    disc(u,h,d-.42,r*.24,1.58,iron,10)
    disc(u,h,d+.21,r*.18,.31,brass,6)
    add(new T.TorusGeometry(r,r*.12,7,24).translate(u,h,d),red)
    for(let i=0;i<5;i++){
      const a=i*tau/5+.31
      rod([u,h,d-.11],[u+Math.cos(a)*r,h+Math.sin(a)*r,d],r*.073,oxide)
    }
  }
  return {add,plate,rod,tube,disc,wheel}
}

function shelter({add,plate,rod,tube}) {
  // Two unequal sheets leave a slot over the existing pendant bracket.
  // Fold the torn edge down using the actual corrugated shell, not an alpha cut.
  for(const sign of [-1,1]) {
    const nx=42,ny=9
    const cloth=new T.PlaneGeometry(1,1,nx,ny)
    const pos=cloth.attributes.position
    for(let i=0;i<pos.count;i++){
      const u=(pos.getX(i)+.5)*10.48+(sign<0?-11.48:1)
      const v=.5-pos.getY(i)
      const torn=Math.max(0,1-Math.abs(u-7.15)*.39)
      const fold=Math.max(0,1-Math.abs(u+10.8)*.33)
      const corrugation=.125*Math.cos(u*5.5)
      const loss=torn*(2.42+.49*Math.cos(u*13.3))+.5*fold
      const d=1.86+v*(6.78-loss)
      const h=25.15-1.13*v+corrugation-(torn*1.47+fold*1.06)*v**4
      pos.setXYZ(i,u,h,d)
    }
    cloth.computeVertexNormals()
    add(cloth,sign>0?oxide:steel)
    const u=sign*9.98
    plate(u,21.58,2.83,.92,6.93,1.31,iron)
    for(const h of [18.46,24.69]) plate(u,h,3.57,1.33,.74,.39,lip)
    rod([u,18.5,3.62],[u,23.54,7.94],.29,steel)
    rod([u,22.06,3.35],[u,22.06,6.75],.19,brass)
    rod([u,24.85,2.64],[u,23.65,8.43],.31,tar)
    plate(sign*6.09,24.69,3,10.68,.49,1.62,iron)
    rod([sign*1.23,24.91,2.62],[sign*1.23,23.81,8.59],.17,lip)
  }
  tube([[-11.33,23.12,8.26],[-9.88,23.8,8.54],[-6,23.88,8.59],[-1.04,23.91,8.59]],.21,tar)
  tube([[1.03,23.91,8.59],[4.38,23.84,8.56],[5.58,23.15,7.36],[6.05,21.76,7.31]],.19,steel)
  rod([9.3,23.84,8.42],[11.39,23.91,8.58],.2,iron)
  // Return the roof power line to the existing lamp arm, clear of its lens.
  tube([[-10,22.16,3.38],[-7.88,20.87,3.67],[-4.66,20.54,3.45],[0,22.59,3.44]],.14,tar)
}

function airlock({plate,disc,rod,wheel,tube}) {
  // Preserve the two sliding door seams and original caution bars at h=5.28.
  for(const sign of [-1,1]) {
    const x=4.06*sign
    plate(x,2.67,3.55,7.02,2.84,.39,iron)
    plate(x,3.78,3.81,6.48,.29,.18,lip)
    for(let i=0;i<4;i++) plate(x-2.33+i*1.42,2.47,3.79,.55,1.58,.16,i===2?oxide:brass,-.44)
    plate(sign*7.52,9.9,3.59,.36,11.43,.41,tar)
    for(const h of [6.15,14.45]) {
      plate(sign*7.51,h,3.9,.89,1.52,.33,steel)
      disc(sign*7.51,h,4.12,.19,.21,brass,6)
    }
  }
  // Raised enamel number in a bolted iron frame.
  plate(-4.04,10.76,3.93,5.55,4.96,.37,lip)
  plate(-4.04,10.76,4.17,5.23,4.61,.21,seal)
  for(const h of [9.29,12.34]) plate(-5.07,h,4.34,1.55,.39,.14,enamel)
  for(const x of [-5.72,-4.42]) plate(x,10.8,4.34,.39,2.89,.14,enamel)
  plate(-2.98,12.34,4.34,1.73,.41,.14,enamel)
  plate(-3.02,10.71,4.34,.43,3.4,.14,enamel,-.37)
  for(const h of [8.93,12.64]) for(const x of [-6.29,-1.79]) disc(x,h,4.32,.14,.16,brass,6)
  disc(4.03,10.09,3.86,2.48,.43,tar)
  disc(4.03,10.09,4.12,2.21,.34,steel)
  wheel(4.03,10.09,5.03,1.76)
  // Locking dogs extend only over the right door leaf.
  for(const h of [7.22,13.02]) {
    rod([4.03,h-1.27,4],[4.03,h+1.27,4],.29,steel)
    plate(4.03,h,4,.98,.66,.83,brass)
  }
  tube([[-10.44,16.66,2.49],[-10.44,16.62,3.89],[-10.44,14.1,4.31],
    [-10.44,4.3,4.31],[-10.17,2.41,4.19],[-10.17,2.17,2.29]],.55,oxide)
  for(const h of [4.6,13.18]) {
    plate(-10.44,h,3.21,1.56,1.18,2.15,iron)
    rod([-10.44,h-.31,4.32],[-10.44,h+.31,4.32],.72,lip)
  }
}

// The central pier between the two glazed bays is at z=-5.25. Use a raised
// armoured dial with a red overload arc, loose capillary tube and seized valve.
function pressure({plate,rod,disc,tube,wheel}) {
  plate(0,14.05,4.94,2.24,9.01,1.06,iron)
  disc(0,14.24,5.47,2.43,1.49,tar)
  disc(0,14.24,6.28,2.26,.45,brass)
  disc(0,14.24,6.54,1.86,.17,enamel)
  for(let i=0;i<15;i++) {
    const a=3.99-.351*i, x=Math.cos(a), y=Math.sin(a)
    rod([x*1.31,14.24+y*1.31,6.65],[x*1.77,14.24+y*1.77,6.65],i%2?.062:.107,i>10?red:seal)
  }
  rod([-.41,13.92,6.76],[1.08,15.14,6.76],.145,tar)
  disc(0,14.24,6.87,.29,.26,oxide)
  tube([[0,12.21,5.3],[0,10.81,5.33],[1.95,9.04,5.28],
    [8.11,8.97,5.06],[9.46,8.27,5.07],[10.22,6.98,4.96]],.53,oxide)
  for(const u of [2,7.4]){
    plate(u,9,3.85,.81,1.59,2.53,iron)
    rod([u-.29,9,5.11],[u+.29,9,5.11],.72,lip)
  }
  disc(5.12,8.97,5.25,.94,1.96,iron)
  wheel(5.12,8.97,6.55,1.58)
  // Clamped lower remnant of the elbow, torn open to reveal the black bore.
  tube([[10.88,5.29,4.89],[11.04,3.69,4.91],[11.36,2.45,4.51],[11.38,2.35,1.97]],.55,oxide)
  rod([10.88,5.15,4.89],[10.88,5.44,4.89],.62,brass)
  rod([10.88,5.42,4.89],[10.88,5.47,4.89],.42,tar)
  tube([[0,18.29,4.96],[-1.65,17.46,5.36],[-2.42,7.69,5.04],[-4.62,5.51,4.31],
    [-6.88,6.75,4.07],[-7.51,8.92,1.86]],.17,tar)
  // A cracked lower pane under a skewed temporary cover. Keep the original
  // mullions and the brighter transom clear on either side of the repair.
  plate(-13.8,15.32,3.19,3.52,3.72,.39,tar,-.17)
  for(let i=0;i<3;i++) plate(-15.03+i*1.18,15.34-i*.19,3.5,1.08,3.51-i*.27,.28,i===1?iron:oxide,-.17)
  for(const h of [14.46,16.17]) plate(-13.84,h,3.81,4.39,.36,.3,lip,-.17)
  for(const u of [-15.67,-12.08]) disc(u,16.17-(u+13.84)*.17,4.02,.15,.19,tar,6)
  for(const [x,y] of [[-16.11,18.38],[-17.2,16.59],[-18.72,17.83]])
    rod([-16.92,17.17,3.52],[x,y,3.52],.065,seal)
}

export function buildServiceBay(surface) {
  const root=new T.Group(), parts=[]
  root.name='night-shift.service-bay'
  const door=face(parts,-77,29,Math.PI/4)
  shelter(door)
  airlock(door)
  pressure(face(parts,-68,-5.25,Math.PI/2))
  const mesh=new T.Mesh(mergeGeometries(parts),wornMetal(surface))
  for(const g of parts) g.dispose()
  mesh.name='service-bay.hood-and-locks'
  mesh.castShadow=mesh.receiveShadow=true
  root.add(mesh)
  return {
    root,
    dispose(){
      root.removeFromParent()
      mesh.geometry.dispose()
      mesh.material.dispose()
      root.clear()
    },
  }
}
