// PLACEHOLDER_WC3. Local detailing of the supplied mountless rig. Positions in
// the GLB bind frame use +Y up, +Z forward and 0.375 units per source unit.
import * as T from 'three'
import {attribute,vec3,uniform} from 'three/tsl'
import {ensureNodeMaterial} from '../../models/tsl-node-material.mjs'

const {sin,cos,exp} = Math
const {smoothstep} = T.MathUtils
const scale = .375

// Restrict light to the actual eyeball triangles. Normal depth testing lets
// lids, lashes and the loose lock across the forehead mask the iris.
function face(mesh) {
  const {position,skinIndex} = mesh.geometry.attributes
  const tint = new Float32Array(position.count*3).fill(1)
  const eyes = new Float32Array(position.count)
  const bones = mesh.skeleton.bones
  for (let i=0;i<position.count;i++) {
    const x=position.getX(i)/scale, y=position.getY(i)/scale, z=position.getZ(i)/scale
    if (y<99 || y>113 || Math.abs(x)>5.6 || z<1) continue
    if (/^[LR]_eye_bind_jnt$/.test(bones[skinIndex.getX(i)]?.name)) {
      eyes[i] = .1+.9*smoothstep(z,6.78,7.26)
      continue
    }
    const hollow = exp(-((Math.abs(x)-1.84)**2)/1.75-((y-106.76)**2)/.81)
    const cheek = exp(-((Math.abs(x)-3)**2)/.9-((y-103.38)**2)/2.1)
    const shade = 1-.54*hollow-.27*cheek
    tint.set([.86*shade,.99*shade,1.15*shade],i*3)
  }
  mesh.geometry.setAttribute('color',new T.BufferAttribute(tint,3))
  mesh.geometry.setAttribute('soulLight',new T.BufferAttribute(eyes,1))
  const source = mesh.material
  const m = mesh.material = ensureNodeMaterial(source)
  m.vertexColors = true
  const pulse = uniform(1)
  const iris = attribute('soulLight','float')
  m.emissiveNode = vec3(.04,.73,1.95).mul(iris).add(vec3(.65,1.4,1.7).mul(iris.pow(5))).mul(pulse)
  if (m!==source) source.dispose()
  return pulse
}

// Narrow tapering strands, skinned along the same chain as the alpha cards.
// They remain in the depth and shadow passes as the head and turntable turn.
function flyaways(source) {
  const skeleton = source.skeleton
  const ids = new Map(skeleton.bones.map((b,i)=>[b.name,i]))
  const points=[],indices=[],joints=[],weights=[],colors=[]
  const v=new T.Vector3(), m=new T.Matrix4()
  for (const [prefix,count,side] of [['R_hair_B',5,-1],['L_hair_C',3,1],['L_hair_B',3,1]]) {
    const chain = Array.from({length:count},(_,i)=>ids.get(prefix+'_0'+(i+1)+'_bind_jnt'))
    if (chain.some(i=>i===undefined)) continue
    const knots = chain.map(i=>new T.Vector3().setFromMatrixPosition(m.copy(skeleton.boneInverses[i]).invert()))
    const last = knots[count-1]
    knots.push(last.clone().add(new T.Vector3(side*.72,-1.48,.27)))
    for (let strand=0;strand<8;strand++) {
      const curve = new T.CatmullRomCurve3(knots.map((p,i)=>{
        const q = i/count
        return p.clone().add(new T.Vector3(side*(strand-3.5)*(.031+.108*q)+.08*sin(strand+i),
          q*q*.26*sin(strand*12),.11+.045*strand+.11*sin(q*4+strand)))
      }))
      const start = points.length/3, steps=count*5
      for (let i=0;i<=steps;i++) {
        const f=i/steps, node=Math.min(f*count,count-1), j=Math.floor(node)
        curve.getPoint(f,v)
        const r=(.019+.006*(strand%3))*(1-f**1.55)
        for (const dir of [-1,1]) {
          points.push(v.x+dir*r,v.y,v.z+dir*r*.45)
          joints.push(chain[j],chain[Math.min(j+1,count-1)],0,0)
          weights.push(1-(node-j),node-j,0,0)
          const c=(.32+.1*(strand%4))*(1-.44*f)
          colors.push(.81*c,.92*c,c)
        }
        const k=start+i*2
        if (i) indices.push(k-2,k-1,k,k,k-1,k+1)
      }
    }
  }
  if (!indices.length) return
  const g = new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setAttribute('skinIndex',new T.Uint16BufferAttribute(joints,4))
  g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(indices)
  g.computeVertexNormals()
  const locks = new T.SkinnedMesh(g,new T.MeshStandardMaterial({
    vertexColors:true,side:T.DoubleSide,roughness:.57,metalness:.04,
  }))
  locks.bind(skeleton,source.bindMatrix)
  locks.frustumCulled = false
  locks.castShadow = locks.receiveShadow = true
  source.parent.add(locks)
}

export function dressKnight(rig) {
  const body=rig.meshes.find(m=>m.name.includes('main_geo'))
  const pulse=face(body)
  flyaways(body)
  const chains=[]
  for (const bone of body.skeleton.bones) {
    const id=/^([LRB])_hair_(?:([ABC])_)?0(\d)_bind_jnt$/.exec(bone.name)
    const cloth=/^([LRM])_cape_0(\d)_bind_jnt$/.exec(bone.name)
    if (!id && !cloth) continue
    const link=Number(id?.[3]??cloth[2])
    const side=(id??cloth)[1]
    const phase=side==='R'?1.5:side==='L'?3.1:.2
    const fine=id && (id[2]==='B'||id[2]==='C')
    const delay=(cloth ? .105 : .052)*link+.034*phase
    const gain=cloth ? (side==='M' ? .13 : .55)*[0,.21,.57,.84,1][link]
      : fine ? (link===1 ? .55 : 1.08) : side==='B' ? .54 : 1.25
    chains.push({bone,link,delay,gain,phase,cloth:!!cloth,fine,base:bone.quaternion.clone()})
  }
  for (const mesh of rig.meshes) {
    const mat=mesh.material
    if (/cape_geo/.test(mesh.name)) {
      mat.side=T.DoubleSide
      mat.color.setHex(0x849cc3)
    }
    if (/hair(Hard|Soft)_geo/.test(mesh.name)) {
      mat.color.setRGB(1.15,1.23,1.32)
      mat.roughness=.88
    }
    if (/weapon_geo/.test(mesh.name)) mat.emissiveIntensity=2.15
    if (/icecrown_throne_geo/.test(mesh.name)) {
      mat.color.setHex(0xb0d6f5)
      mat.emissiveIntensity=.56
    }
  }
  const offset=new T.Quaternion(), angles=new T.Euler()
  return (t,yaw,wind) => {
    // Reproject a single world-space wind into the rotated figure. Delayed
    // samples give the pinned chains inertia without frame-rate integration.
    const c=cos(yaw),s=sin(yaw)
    for (const {bone,link,delay,gain,phase,cloth,fine,base} of chains) {
      const time=t-delay
      const force=wind(time)
      const sway=force*c-.19*s
      const lift=force*s+.19*c
      const wave=sin(time*(cloth?3.4:5.7)+phase-.56*link)+.39*sin(time*8.4+link)
      const bend=gain*(cloth ? .096 : fine ? .138 : .13)
      angles.set(-bend*(lift*.54+wave*.22+force*.19),bend*wave*.21,
        bend*(sway+.29*wave+.12*sin(2.9*time+link)))
      bone.quaternion.copy(base).multiply(offset.setFromEuler(angles))
    }
    pulse.value=.92+.09*sin(t*2.1)+.06*wind(t)
  }
}
