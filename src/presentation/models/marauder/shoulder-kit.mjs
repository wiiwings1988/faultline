import * as T from 'three'
import {humanCrest} from '../../human-crest.mjs'

// 01J. Bind coordinates of the current suit. X points to the wearer's left.
// Rig length units are used throughout, before the model's uniform scale.
const RADIUS = .195
const CENTER_Y = .971
const CENTER_Z = .044
const kits = new WeakMap()

// Rotate the original smoothed normal and tangent together, only along the
// sleeve triangles whose slope changed. Keep all other source normals.
function fitSleeves(geometry,original,changed) {
  const pos=geometry.attributes.position, idx=geometry.index.array
  const normal=original.normal.clone(), tangent=original.tangent?.clone()
  const touched=new Set()
  for (let i=0;i<idx.length;i+=3) {
    const a=idx[i], b=idx[i+1], c=idx[i+2]
    if (changed[a] || changed[b] || changed[c]) touched.add(a).add(b).add(c)
  }
  const surface=new T.BufferGeometry().setIndex(geometry.index)
  surface.setAttribute('position',original.position)
  surface.computeVertexNormals()
  const before=surface.attributes.normal
  surface.deleteAttribute('normal')
  surface.setAttribute('position',pos)
  surface.computeVertexNormals()
  const a=new T.Vector3(),b=new T.Vector3(),turn=new T.Quaternion()
  for (const i of touched) {
    a.fromBufferAttribute(before,i)
    b.fromBufferAttribute(surface.attributes.normal,i)
    if (a.lengthSq()<.5 || b.lengthSq()<.5) continue
    turn.setFromUnitVectors(a,b)
    for(const attr of [normal,tangent]) if(attr) {
      a.fromBufferAttribute(attr,i).applyQuaternion(turn)
      attr.setXYZ(i,a.x,a.y,a.z)
    }
  }
  geometry.setAttribute('normal',normal)
  if(tangent) geometry.setAttribute('tangent',tangent)
}

// Caps share their bones with the elbow sleeve and hose. Find whole connected
// pieces in bind space, joining split normals/UV seams only for this lookup.
// Different death variants have different triangle order and extra fragments.
function openSockets(body) {
  const g = body.geometry, {position, skinIndex} = g.attributes
  if (g.userData.bareCount) {
    // The authored suit puts only the removable shells at the end of the draw.
    // Share vertex buffers without changing draw ranges on unequipped troops.
    const open=new T.BufferGeometry()
    for (const [name,attribute] of Object.entries(g.attributes)) open.setAttribute(name,attribute)
    open.setIndex(g.index)
    open.setDrawRange(0,g.userData.bareCount)
    open.boundingBox=g.boundingBox
    open.boundingSphere=g.boundingSphere
    return open
  }
  const index = g.index.array
  const parent = new Int32Array(position.count)
  const weld = new Map(), point = new T.Vector3()
  function root(i) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  for (let i=0;i<position.count;i++) {
    point.fromBufferAttribute(position,i).multiplyScalar(1e4).round()
    const key = point.x+','+point.y+','+point.z
    if (!weld.has(key)) weld.set(key,i)
    parent[i] = weld.get(key)
  }
  for (let i=0;i<index.length;i+=3) {
    const a=root(index[i])
    parent[root(index[i+1])]=a
    parent[root(index[i+2])]=a
  }
  const bounds = new Map()
  for (let i=0;i<position.count;i++) {
    const id=root(i)
    if (!bounds.has(id)) bounds.set(id,new T.Box3())
    bounds.get(id).expandByPoint(point.fromBufferAttribute(position,i))
  }
  const caps = new Set()
  for (const [id,{min,max}] of bounds) {
    if (min.y>.73 && max.y>.92 && min.z>-.20 && max.x-min.x>.18 &&
        Math.abs(max.x+min.x)>.56) caps.add(id)
  }
  const visible=[]
  for (let i=0;i<index.length;i+=3) {
    if (!caps.has(root(index[i]))) visible.push(index[i],index[i+1],index[i+2])
  }
  // Recess just the small flexible connectors that used to disappear into
  // the cap. Leave both gun assemblies and their firing transforms intact.
  const sockets = new T.BufferGeometry()
  const corrected = position.clone()
  const changed = new Uint8Array(position.count)
  for (let i=0;i<position.count;i++) {
    if (caps.has(root(i))) continue
    const joint=body.skeleton.bones[skinIndex.getX(i)].name
    if (!/^BoneArm[RL]$/.test(joint)) continue
    const y=position.getY(i)
    if (y>.74 && position.getZ(i)>-.18) {
      corrected.setY(i,.696+.21*(y-.74))
      changed[i]=1
    }
  }
  for (const [key,buffer] of Object.entries(g.attributes)) {
    sockets.setAttribute(key, key==='position' ? corrected : buffer)
  }
  sockets.setIndex(visible)
  fitSleeves(sockets,g.attributes,changed)
  return sockets
}

// All hardware is one vertex-coloured skinned draw. The two spheres together
// are one separate draw, with continuous normals and no UV seam to catch light.
class Parts {
  positions=[]
  normals=[]
  colors=[]
  indices=[]
  weights=[]
  sides=[]
  faces=[]

  add(piece,joint,side,color) {
    const {position,normal} = piece.attributes
    const offset = this.positions.length/3
    for (let i=0;i<position.count;i++) {
      this.positions.push(position.getX(i),position.getY(i),position.getZ(i))
      this.normals.push(normal.getX(i),normal.getY(i),normal.getZ(i))
      this.indices.push(joint,0,0,0)
      this.weights.push(1,0,0,0)
      if (color) this.colors.push(color.r,color.g,color.b)
      else this.sides.push(side)
    }
    if (piece.index) {
      for (const i of piece.index.array) this.faces.push(i+offset)
    } else {
      for (let i=0;i<position.count;i++) this.faces.push(i+offset)
    }
    piece.dispose()
  }
  finish() {
    const g=new T.BufferGeometry()
    g.setIndex(this.faces)
    g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3))
    g.setAttribute('normal',new T.Float32BufferAttribute(this.normals,3))
    g.setAttribute('skinIndex',new T.Uint16BufferAttribute(this.indices,4))
    g.setAttribute('skinWeight',new T.Float32BufferAttribute(this.weights,4))
    if (this.colors.length) g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3))
    if (this.sides.length) g.setAttribute('hgSide',new T.Float32BufferAttribute(this.sides,1))
    return g
  }
}

function mount(parts,bone,side,team) {
  const x = side*.393, z = CENTER_Z
  const iron=new T.Color(0x454856), steel=new T.Color(0xa89f8e)
  const dark=new T.Color(0x202331), amber=new T.Color(0xfab446)
  const add=(geo,paint)=>parts.add(geo.translate(x,0,z),bone,side,paint)
  // Chamfered, painted load ring. The orb's lowest point is .776, .025
  // above the isolated black recess in this shared joint's bind frame.
  function ring(y,top,bottom,h,color) {
    add(new T.CylinderGeometry(top,bottom,h,10).rotateY(Math.PI/10).translate(0,y,0),color)
  }
  ring(.679,.132,.102,.049,dark)
  ring(.703,.171,.131,.024,iron)
  ring(.724,.172,.172,.029,team)
  ring(.741,.159,.173,.012,steel)
  ring(.747,.122,.132,.008,dark)

  for (const forward of [-1,1]) {
    for (const out of [-1,1]) {
      // Four yellow stops are fixed to the saddle, never to the liquid.
      const a=Math.atan2(out*.105,forward*.122)
      const block=(w,h,d,r,y,tilt,color)=>{
        const p=new T.BoxGeometry(w,h,d).rotateX(tilt).translate(0,y,r).rotateY(a)
        add(p,color)
      }
      block(.052,.067,.035,.154,.748,-.19,iron)
      block(.039,.046,.026,.144,.789,-.34,amber)
      block(.042,.012,.032,.136,.810,-.35,amber)
      add(new T.CylinderGeometry(.012,.012,.017,8).rotateX(Math.PI/2)
        .translate(0,.742,.171).rotateY(a),steel)
    }
  }
  // Small paired status lenses flank the manual release on the outside.
  for(const dir of [-1,1]) {
    add(new T.BoxGeometry(.012,.012,.019).translate(side*.166,.726,dir*.037),amber)
  }
  add(new T.BoxGeometry(.018,.030,.037).translate(side*.168,.710,0),dark)
  add(new T.BoxGeometry(.012,.014,.028).translate(side*.182,.710,0),new T.Color(0xb74729))
}

// Paint the wing emblem on a small dark, forward-raked breastplate. It must
// survive losing both conventional shoulder markings without painting a ball.
function chestBadge(parts,bone) {
  if (bone<0) return
  const frame=(geo,color)=>parts.add(geo.rotateX(-.13).translate(-.129,.810,.307),bone,0,color)
  frame(new T.BoxGeometry(.132,.078,.063).translate(0,0,-.0235), new T.Color(0x514f49))
  const ink=new T.Color(0xf3eadb)
  for (const outline of humanCrest.plates) {
    const mark=new T.Shape(outline.map(([x,y])=>new T.Vector2(x*.00225,y*.00225)))
    frame(new T.ShapeGeometry(mark).translate(0,0,.0105),ink)
  }
}

function assemble(body) {
  const skeleton = body.skeleton
  const bone = name=>skeleton.bones.findIndex(b=>b.name===name)
  const authored=!!body.geometry.userData.bareCount
  const cut = authored ? body.geometry.userData.split : body.geometry.attributes.position.count===2100
  const right = cut ? bone('BoneShoulderR') : bone('BoneArmR')
  const left = bone('BoneArmL')
  if (left<0 || right<0) throw new Error('Missing marauder shoulder rig')
  const mounts = new Map(), balls = new Parts()
  for (const side of [-1,1]) {
    balls.add(new T.SphereGeometry(RADIUS,32,20)
      .translate(side*.393,CENTER_Y,CENTER_Z),side<0?right:left,side)
  }
  const mercury=balls.finish()
  const bodyShell=openSockets(body)
  const kit={
    mercury, bodyShell, radius:RADIUS,
    cradle(team) {
      const key=team.getHex()
      if (!mounts.has(key)) {
        const parts=new Parts()
        mount(parts,right,-1,team)
        mount(parts,left,1,team)
        if (!authored) chestBadge(parts,bone('BoneBack02'))
        mounts.set(key,parts.finish())
      }
      return mounts.get(key)
    },
  }
  const base=body.geometry
  base.addEventListener('dispose',function release(){
    base.removeEventListener('dispose',release)
    kits.delete(base)
    bodyShell.dispose()
    mercury.dispose()
    for (const cradle of mounts.values()) cradle.dispose()
  })
  return kit
}

export function shoulderKit(body) {
  if (!kits.has(body.geometry)) kits.set(body.geometry,assemble(body))
  return kits.get(body.geometry)
}
