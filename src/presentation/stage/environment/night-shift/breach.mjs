import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {mix} from 'three/tsl'

// The exposed wires need a real opening, including in the shadow pass.
// The cast-channel primitive also carries the sills and longitudinal rail.
// Identify only the crossbars by their end caps and depth in the GLB.
export function damagedDrain(road) {
  const slots=[]
  road.getObjectByName('Road').traverse(node=>{
    if(!node.isMesh || !node.material.name.startsWith('Cast channels'))return
    const source=node.geometry
    const cut=source.clone()
    const p=cut.attributes.position, ids=cut.index
    const removed=new Set()
    for(let i=0;i<p.count;i++){
      const x=p.getX(i), y=p.getY(i), z=p.getZ(i)
      if(x< -33.45 || x> -30.34 || z<68 || z>90)continue
      if(Math.abs(y+.72)>.001 && Math.abs(y+.08)>.001)continue
      if(z>70 && z<84){ removed.add(i); continue }
      const weight=(x+30.345)/-3.09
      const bend=z<70 ? .44 : Math.max(0,1-(z-84)/5)
      p.setY(i,y+weight*bend*.72)
      p.setZ(i,z+weight*bend*(z<70?.79:-.62))
    }
    const kept=[]
    for(let j=0;j<ids.count;j+=3){
      const a=ids.getX(j), b=ids.getX(j+1), c=ids.getX(j+2)
      if(!removed.has(a)&&!removed.has(b)&&!removed.has(c))kept.push(a,b,c)
    }
    cut.setIndex(kept)
    cut.computeVertexNormals()
    cut.computeBoundingSphere()
    slots.push({node,source,cut})
  })
  return {
    show(active){for(const {node,source,cut} of slots)node.geometry=active?cut:source},
    dispose(){for(const {node,source,cut} of slots){node.geometry=source;cut.dispose()}slots.length=0},
  }
}

// A flattened load cradle slid off the personnel ramp and peeled back
// a section of the drain. Keep the pieces at road level and leave the
// two wheel paths clear. All coordinates precede the road's turn and scale.
export function buildBreach(bed,surface) {
  const root=new T.Group()
  root.name='night-shift.breached-duct'
  const iron=0x65635d, soot=0x292b2b, rust=0x9e4724, zinc=0xaea491
  const safety=0xe49b36, bronze=0xb07239, rubber=0x272420
  const metal={p:[],rgb:[]}, rubble={p:[],rgb:[]}
  const tint=new T.Color(), stain=new T.Color(0x7d3c26)
  const up=new T.Vector3(0,1,0)
  let seed=1382383
  function rand() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  }
  const range=(a,b)=>a+rand()*(b-a)
  const point=(x,z,h=0)=>new T.Vector3(x,bed(x,z)+h,z)
  function add(geometry,color,base,batch=metal) {
    const pos=geometry.attributes.position, index=geometry.index
    const wear=rand()*.21
    for (let i=0;i<(index?.count??pos.count);i++) {
      const n=index?index.getX(i):i
      const x=pos.getX(n), y=pos.getY(n), z=pos.getZ(n)
      const speckle=Math.sin(x*6.2+z*2.27)*Math.cos(y*8+z*4)
      const occlusion=.42+.58*T.MathUtils.smoothstep(y,base-.17,base+.42)
      tint.setHex(color).lerp(stain,wear+Math.max(0,speckle-.38)*.6)
        .multiplyScalar((1+.19*speckle)*occlusion)
      batch.p.push(x,y,z)
      batch.rgb.push(tint.r,tint.g,tint.b)
    }
    geometry.dispose()
  }
  // A creased rectangular section. Its broad face follows both end seats,
  // so the lifted fragment has a grounded end even on the bank.
  function girder(a,b,width,depth,color) {
    const along=b.clone().sub(a), span=along.length()
    const side=new T.Vector3().crossVectors(along,up).normalize()
    const normal=new T.Vector3().crossVectors(side,along).normalize()
    const basis=new T.Matrix4().makeBasis(along.normalize(),normal,side)
    basis.setPosition(a.clone().lerp(b,.5))
    const g=new T.BoxGeometry(span,depth,width).applyMatrix4(basis)
    add(g,color,Math.min(a.y,b.y)-depth*.5)
  }
  function bolt(p,r=.36) {
    add(new T.CylinderGeometry(r,r*1.15,.21,6).translate(p.x,p.y,p.z),zinc,p.y-.24)
    add(new T.CylinderGeometry(.5*r,.5*r,.06,6).translate(p.x,p.y+.107,p.z),soot,p.y-.13)
  }
  // Rolled lips with alternating primer, exposed steel and ochre safety
  // paint. The displaced rails buckle at their impact-side mounting eyes.
  function beam(a,b,width,depth,color) {
    girder(a,b,width,depth,color)
    const v=b.clone().sub(a).cross(up).normalize().multiplyScalar(width*.39)
    v.y=depth*.51
    girder(a.clone().add(v),b.clone().add(v),width*.18,.095,zinc)
  }
  function conduit(path,r,color) {
    const spline=new T.CatmullRomCurve3(path)
    add(new T.TubeGeometry(spline,5*path.length,r,7),color,Math.min(...path.map(p=>p.y))-r,
      color===rubber?rubble:metal)
  }
  function cradle() {
    const frame=(u,v,h=.32)=>point(-45+u*.93+v*.37,68.5-u*.37+v*.93,h)
    const A=frame(-5.5,-10), B=frame(5.5,-10), C=frame(4.2,10), D=frame(-5.5,10)
    const kink=frame(3.48,3.35,1.48)
    beam(A,D,.87,.73,iron)
    beam(A,B,1.17,.7,rust)
    beam(B,kink,.98,.68,safety)
    beam(kink,C,.79,.56,rust)
    beam(D,C,1.04,.84,iron)
    for (const p of [A,B,C,D]) {
      add(new T.CylinderGeometry(1.06,1.28,.67,8).translate(p.x,p.y,p.z),soot,p.y-.35)
      bolt(p.clone().addScaledVector(up,.49),.57)
    }
    girder(frame(-4.9,-8.83,.33),frame(4.72,-1.48,.55),.57,.3,zinc)
    girder(frame(-4.86,.43,.4),frame(3.95,-7.88,.79),.64,.4,iron)
    beam(frame(-5.59,.11,.32),frame(3.92,-1.04,.68),.66,.47,rust)
    for (const s of [-1,1]) {
      girder(frame(-4.8,8.02+s*.54,.34),frame(.93,4.82+s*.54,.66),.45,.59,iron)
    }
    // Folded cover torn across its free edge. Give each fold an underside
    // and an independent sheared end, preserving the central opening.
    const heights=[.26,.42,.37,1.06,1.33,.75,.49,.41,.92,.38]
    for (let i=0;i<heights.length;i++) {
      const v=i*.71+2.2
      const a=frame(-5.7+rand()*.39,v,.65)
      const b=frame(range(-.48,2.38),v,heights[i])
      girder(a,b,.83,.19,i%2?iron:0x87847e)
      if (i===3||i===7) bolt(a.clone().addScaledVector(up,.17),.24)
    }
    for (let i=0;i<4;i++) {
      const v=-8.4+i*1.7
      girder(frame(-5.89,v,.71),frame(-5.11,v+.56,.71),.82,.12,safety)
    }
    // Broken retaining ring and separated roller on the outbound side.
    const p=frame(-8.54,-3.82,.32)
    add(new T.TorusGeometry(3.02,.34,6,26,5.65).rotateX(-Math.PI/2)
      .rotateY(1.7).translate(p.x,p.y,p.z),bronze,p.y-.28)
    for (const angle of [.19,1.66,3.09,4.9]) {
      const q=p.clone().add(new T.Vector3(2.94*Math.cos(angle),0,2.94*Math.sin(angle)))
      girder(p,q,.42,.37,iron)
    }
    bolt(p.clone().addScaledVector(up,.28),.94)
  }
  cradle()

  // The grate was pulled outwards in two pieces. Its nominal 1.4 pitch
  // matches the original road mesh, with missing bars between the tears.
  const tooth=(s,w,h)=>point(-33.57-w*2.98-s*.29,70.2+s-w*.65,h)
  const pivot=tooth(0,0,.15), crest=tooth(4,0,1.41), torn=tooth(9,0,.32)
  beam(pivot,crest,.42,.42,rust)
  beam(crest,torn,.46,.39,zinc)
  beam(tooth(0,1,.25),tooth(6.2,1,.55),.37,.45,iron)
  for (let i=0;i<7;i++) {
    const s=i*1.4, length=i===4?.41:i===6?.69:1
    const h=.24+1.13*Math.max(0,1-Math.abs(s-4)*.22)
    girder(tooth(s,0,h),tooth(s,length,range(.17,.65)),.44,.45,i%2?iron:zinc)
  }
  // Three damaged conduits emerge below the open slots. Pin their free
  // ends to the surveyed shoulder and expose the thin stranded wire.
  for (let i=0;i<3;i++) {
    const f=i*1.16
    const start=new T.Vector3(-31.85,-.6,81+f)
    const end=point(-47+i*.7,80+f*2,.28)
    const path=[start,point(-32.65,80.55+f,.3),point(-35,79.04+f,.54+f*.26),
      point(-38.7,79.22+f,.32+f*.23),point(-43,81.58+f,.46),end]
    conduit(path,i===1?.36:.29,[rubber,rust,rubber][i])
    for (const side of [-1,1]) {
      conduit([end,point(end.x-.97,end.z+side*.25,.18),
        point(end.x-range(1.5,3.1),end.z+side*range(.3,1.2),.1)],.1,bronze)
    }
  }
  // Bent fastening hoops and stripped rails out beyond the turn.
  for (const [x,z,a] of [[-38,85,.36],[-25.8,76,-.67],[42,-85,-.4],[47,-80,.83]]) {
    const at=(u,v,h)=>point(x+u*Math.cos(a)-v*Math.sin(a),z+u*Math.sin(a)+v*Math.cos(a),h)
    const lip=at(.1,.4,1.06)
    beam(at(-3.5,0,.15),lip,.61,.36,iron)
    beam(lip,at(4.7,-.42,.29),.66,.42,rust)
    for (const s of [-1,1]) {
      girder(at(s*3.24,-.12,.41),at(s*3.6,2.22,.17),.68,.45,zinc)
    }
  }
  // Angular ballast and shards in short impact fans, with large chunks
  // clustered close and only a few light chips reaching the travel lane.
  for (const [x,z,radius,count] of [[-39,73,11,72],[-51,61,10,46],[-34,85,8,31],
    [-25,78,6,26],[-52,87,7,17],[42,-84,13,49],[40,-72,8,17],[38,-109,6,12]]) {
    for (let i=0;i<count;i++) {
      const f=rand()**.71, a=rand()*Math.PI*2
      const u=x+Math.cos(a)*radius*f, v=z+Math.sin(a)*radius*f*1.31
      if (Math.abs(u)<19) continue
      const y=bed(u,v)
      if (y< -2.51) continue
      const r=(1.13-.94*f)*range(.41,1.61)
      const g=new T.IcosahedronGeometry(r,0)
      const pos=g.attributes.position
      for(let j=0;j<pos.count;j++){
        const q=pos.getX(j), b=pos.getY(j), c=pos.getZ(j)
        pos.setXYZ(j,q+.29*b,b*(b>0?.52:.83),c*(.84+.21*Math.cos(3*q)))
      }
      const palette=[0x84796c,0x46372c,0xa29178,0x55372f,0x726960,0x7a7972]
      add(g.rotateY(a).translate(u,y+.08,v),palette[Math.floor(rand()*palette.length)],y,rubble)
    }
  }
  // What remains after the mill's old drive and pump were lifted out.
  // Follow the sampled grade at the two ends of each broken anchor shoe.
  // The fractured concrete is mostly buried, not a new walk-blocking pad.
  function shoe(points,paint) {
    const g=new T.BufferGeometry()
    const bottom=points.map(p=>p.clone().addScaledVector(up,-1.5))
    const top=points.map(p=>p.clone().addScaledVector(up,.28))
    const pos=[]
    const tri=(a,b,c)=>pos.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z)
    for(let i=0;i<points.length;i++){
      const j=(i+1)%points.length
      tri(top[i],bottom[i],bottom[j])
      tri(top[i],bottom[j],top[j])
      if(i>0&&j>0)tri(top[0],top[i],top[j])
    }
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    add(g,paint,Math.min(...points.map(p=>p.y)),rubble)
  }
  function bearing(x,z,r,n,start,missing){
    const arc=(a,d,h=0)=>point(x+Math.cos(a)*d,z+Math.sin(a)*d,h)
    const pitch=Math.PI*2/n
    for(let k=0;k<n;k++){
      const a=start+pitch*k
      if(missing.includes(k))continue
      const b=a+pitch*.96
      const out=r+range(1.25,2.56)
      const inner=r-range(1.76,2.82)
      const crumbled=missing.includes((k+1)%n)
      shoe([arc(a,inner),arc(b,inner+.64),arc(crumbled?b-.19:b,out-.48),arc(a,out)],
        k%4?0x736e5f:0x544e45)
      if(crumbled) {
        const a1=arc(a,r,.47),a2=arc(b,r,.89)
        conduit([a1,a2,arc(b+.24,r-.49,.12)],.22,rust)
        continue
      }
      beam(arc(a,r,.42),arc(b,r,.42),1.32,.24,k%3?iron:rust)
      bolt(arc(a+.17,r,.67),.4)
    }
    for(const side of [-1,1]){
      const a=start+side*.32
      const strip=[arc(a,r*.38,.13),arc(a-.32,r*.78,.15),arc(a-.48,r+1,.83),
        arc(a-.58,r+5,.28),arc(a-.86,r+7,.12)]
      conduit(strip,side>0?.37:.21,side>0?rubber:rust)
    }
  }
  bearing(-65.7,68.1,8.9,15,1.98,[3,4,5,11])
  bearing(61,-50,12.8,18,-.32,[2,3,8,11,12,13,17])
  // Paired approach strips lead away from the old pump. Individual panels
  // are lifted or missing at the weak outer joint, leaving irregular gaps.
  for(const [x,z,a,n] of [[56,60,.23,8],[62,-101,-.13,6],[-85,61,.19,6]]){
    const pad=(u,v)=>point(x+u*Math.cos(a)+v*Math.sin(a),z+v*Math.cos(a)-u*Math.sin(a),range(-.46,.08))
    for(let i=0;i<n;i++){
      const v=5.4*i
      for(const s of [-1,1]){
        if(rand()<.23)continue
        const w=range(4.7,6.4)
        shoe([pad(s*.26,v),pad(s*.2,v+5.21),pad(s*w,v+range(2.65,5)),pad(s*w,v+.3)],
          rand()<.36?0x62544a:0x605e55)
      }
    }
  }
  function batch(name,data,metalness,dry,wet) {
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(data.p,3))
    g.setAttribute('color',new T.Float32BufferAttribute(data.rgb,3))
    g.computeVertexNormals()
    const mat=new MeshStandardNodeMaterial({vertexColors:true,metalness,side:T.DoubleSide})
    mat.roughnessNode=mix(dry,wet,surface.terrainWet)
    const mesh=new T.Mesh(g,mat)
    mesh.castShadow=mesh.receiveShadow=true
    mesh.name=name
    root.add(mesh)
  }
  batch('breach.cradle',metal,.51,.68,.36)
  batch('breach.shards',rubble,.045,.88,.56)
  return {root,dispose() {
    root.removeFromParent()
    for (const child of root.children) {child.geometry.dispose();child.material.dispose()}
    root.clear()
  }}
}
