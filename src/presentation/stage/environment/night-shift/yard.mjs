import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {mix} from 'three/tsl'

// A temporary index of the exposed road, apron, iron grilles and wind-blown
// shoulders. All triangles stay in the GLB's own coordinates, before the
// site's scale and turn. No raycasts or CPU placement work during a frame.
export function sampleYard(road, paving) {
  const cells = new Map()
  const cell = n => Math.floor(n/8)
  const key = (x,z) => x+128*z
  function collect(node, parent) {
    if (node.matrixAutoUpdate) node.updateMatrix()
    const matrix = new T.Matrix4().multiplyMatrices(parent,node.matrix)
    for (const child of node.children) collect(child,matrix)
    if (!node.isMesh) return
    const {index, attributes:{position}} = node.geometry
    const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3()
    const point = (v,i) => v.fromBufferAttribute(position,index?index.getX(i):i).applyMatrix4(matrix)
    for (let i=0; i<(index?.count??position.count); i+=3) {
      point(a,i)
      point(b,i+1)
      point(c,i+2)
      if (Math.min(a.y,b.y,c.y)>.68 || Math.max(a.y,b.y,c.y)<-3.1) continue
      const x0=cell(Math.min(a.x,b.x,c.x)), x1=cell(Math.max(a.x,b.x,c.x))
      const z0=cell(Math.min(a.z,b.z,c.z)), z1=cell(Math.max(a.z,b.z,c.z))
      if (x0>15 || x1< -12 || z0>19 || z1< -19) continue
      b.sub(a)
      c.sub(a)
      const det = b.x*c.z-b.z*c.x
      if (Math.abs(det)<1e-6) continue
      const face = [a.x,a.y,a.z,c.z/det,-c.x/det,-b.z/det,b.x/det,b.y,c.y]
      for (let x=x0;x<=x1;x++) for (let z=z0;z<=z1;z++) {
        const id=key(x,z)
        if (!cells.has(id)) cells.set(id,[])
        cells.get(id).push(face)
      }
    }
  }
  for (const name of ['Wind','Road','Apron','Shaft']) {
    const node=road.getObjectByName(name)
    if (node) collect(node,new T.Matrix4())
  }
  if (paving) collect(paving,new T.Matrix4())
  return (x,z) => {
    let y=-3
    for (const t of cells.get(key(cell(x),cell(z)))??[]) {
      const dx=x-t[0], dz=z-t[2]
      const u=dx*t[3]+dz*t[4], v=dx*t[5]+dz*t[6]
      if (u>=-.0001 && v>=-.0001 && u+v<=1.0001) y=Math.max(y,t[1]+u*t[7]+v*t[8])
    }
    return y
  }
}

export function buildYard(height,surface) {
  const root = new T.Group()
  root.name = 'night-shift.drain-crew'
  let seed = 0x6aa48
  function random() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  }
  const between=(a,b)=>a+(b-a)*random()
  const choose=palette=>palette[Math.floor(random()*palette.length)]
  const tau=2*Math.PI
  const iron=0x53544f, nickel=0xc6bca2, red=0x9a4620, brass=0xc0823f, rubber=0x282221
  const organic=[], metal=[]
  const tint=new T.Color()
  function add(g,color,batch=metal,base=0) {
    const {position}=g.attributes, index=g.index
    tint.setHex(color)
    for (let i=0;i<(index?.count??position.count);i++) {
      const k=index?index.getX(i):i
      const x=position.getX(k), y=position.getY(k), z=position.getZ(k)
      const aged=.84+.16*Math.sin(x*8+z*3)*Math.cos(z*6+y)
      const occlusion=.44+.56*T.MathUtils.smoothstep(y,base-.11,base+.26)
      const v=aged*occlusion
      batch.push(x,y,z,tint.r*v,tint.g*v,tint.b*v)
    }
    g.dispose()
  }
  function bar(x,y,z,w,h,d,a,color,batch) {
    add(new T.BoxGeometry(w,h,d).rotateY(-a).translate(x,y,z),color,batch,y-h*.5)
  }
  function nut(x,y,z,r) {
    add(new T.CylinderGeometry(r,r*1.1,r*.78,6).translate(x,y+r*.39,z),nickel,metal,y)
    add(new T.CylinderGeometry(r*.48,r*.48,r*.12,6).translate(x,y+r*.79,z),rubber,metal,y)
  }
  function ring(x,y,z,r,wire,color) {
    add(new T.TorusGeometry(r,wire,6,20).rotateX(-Math.PI/2).translate(x,y,z),color,metal,y-wire)
  }
  function hose(x,z,sign) {
    const points=[]
    for(let i=0;i<=54;i++){
      const t=i/54,a=sign*(t*2.4-.05)*tau,r=1.8+2*t
      const u=x+Math.cos(a)*r, v=z+Math.sin(a)*r*1.25
      points.push(new T.Vector3(u,height(u,v)+.29,v))
    }
    for(const [dx,dz] of [[-5,1.4],[-6,-1.8],[-7.8,-3.7],[-9.7,-4.1]]) {
      const u=x+dx, v=z+sign*dz
      points.push(new T.Vector3(u,height(u,v)+.27,v))
    }
    add(new T.TubeGeometry(new T.CatmullRomCurve3(points),92,.28,6),rubber,organic,-2)
    const end=points.at(-1)
    for (let i=0;i<4;i++) {
      const dx=i*.28-.42
      add(new T.CylinderGeometry(.41,.41,.27,10).rotateZ(Math.PI/2)
        .translate(end.x+dx,end.y+.055,end.z+dx*.18*sign),i%2?brass:iron,metal,end.y-.28)
    }
  }
  // A removed handwheel, its retaining bolts and a long open-ended spanner.
  function service(x,z) {
    const y=height(x,z)+.39
    ring(x,y,z,2.72,.32,red)
    ring(x,y,z,.67,.27,iron)
    for(let i=0;i<5;i++) {
      const a=i*tau/5
      bar(x+1.58*Math.cos(a),y,z+1.58*Math.sin(a),2.27,.35,.37,a,i===3?iron:red)
    }
    nut(x,y-.1,z,.53)
    for(let i=0;i<8;i++) {
      const u=x+between(3.7,7.9),v=z+between(-2.6,1.8)
      nut(u,height(u,v),v,between(.21,.43))
    }
    const u=x+4,v=z+5.5,h=height(u,v)+.23,a=-.36
    bar(u,h,v,5.13,.33,.58,a,nickel)
    ring(u-2.9*Math.cos(a),h,v-2.9*Math.sin(a),.63,.22,iron)
    for (const side of [-1,1]) {
      bar(u+2.57*Math.cos(a)-side*.54*Math.sin(a),h,v+2.57*Math.sin(a)+side*.54*Math.cos(a),1.69,.4,.46,a+side*.39,nickel)
    }
  }
  // A failed pallet at the freight door. Keep the break and iron banding
  // visible from above. Only flat scrap reaches the passable shoulder.
  function boards(x,z,a) {
    const colors=[0x885135,0x6e4630,0xb57d49,0x776047]
    const map=(u,v)=>[x+u*Math.cos(a)-v*Math.sin(a),z+u*Math.sin(a)+v*Math.cos(a)]
    for(const v of [-2.1,-.47,1.17,2.84]) {
      const size=between(5.4,10), shift=between(-.75,.78)
      const [u,w]=map(shift,v)
      const angle=a+between(-.055,.055)
      const h=height(u,w)+.22
      const plank=choose(colors), broken=v===-.47
      // Five splinters remain on the snapped end of the second slat.
      if(broken) {
        const halfWidth=.745, tip=size*.5, shape=new T.Shape()
        shape.moveTo(-tip,-halfWidth)
        for (let i=0;i<=10;i++) shape.lineTo(tip-(i%2?1.31:.22),halfWidth*(i*.2-1))
        shape.lineTo(-tip,halfWidth)
        shape.closePath()
        const g=new T.ExtrudeGeometry(shape,{depth:.5,bevelEnabled:false})
        add(g.rotateX(-Math.PI/2).rotateY(-angle).translate(u,h-.25,w),plank,organic,h-.25)
      } else bar(u,h,w,size,.5,1.49,angle,plank,organic)
      for(const k of [-.45,.36]) {
        const [p,q]=map(shift,k+v)
        bar(p,h+.25,q,size*between(.53,broken ? .61 : .89),.05,.094,angle,0x462d20,organic)
      }
      for (const sign of [-1,1]) {
        if (broken&&sign>0) continue
        const [p,q]=map(shift+sign*(size/2-.48),v)
        nut(p,h+.24,q,.165)
      }
    }
    for(const u of [-1.78,1.65]){
      const [p,q]=map(u,.33)
      bar(p,height(p,q)+.52,q,.43,.11,6.39,a,iron)
    }
  }
  hose(-49.7,-50.2,1)
  hose(50.7,8.9,-1)
  service(-54.6,-37.9)
  service(59,-8)
  boards(-55.5,41.8,-.21)
  boards(61.5,29.6,.73)
  boards(61,-24,.92)

  // A leaf's crease, folded tip, and torn silhouette are geometry. On the
  // grilles accumulated leaves sit on the ribs rather than in the open slots.
  const leaves=[0x79421b,0xb4692d,0xe7ad5c,0x754724,0x9e8040,0xb48943,0x775a34]
  const stone=[0x756558,0x5a554c,0x4e4841,0x968272,0x494745]
  function leaf(x,z,h,l) {
    const a=random()*tau,c=Math.cos(a)*l,s=Math.sin(a)*l
    const point=(u,v,dy)=>[x+u*c-v*s,h+dy*l,z+u*s+v*c]
    const base=point(-.52,0,.03),mid=point(.03,0,.125),tip=point(.56,0,.055)
    tint.setHex(choose(leaves))
    for(const side of [-1,1]){
      const b=point(-.18,.19*side,.035),d=point(.2,.15*side,.022)
      for(const tri of [[base,b,mid],[mid,b,d],[d,tip,mid]]){
        for (const p of side>0?tri:tri.reverse()) {
          const gain=(p===mid?1.18:.84)*(side>0?1:.76)
          organic.push(...p,tint.r*gain,tint.g*gain,tint.b*gain)
        }
      }
    }
  }
  for(const sign of [-1,1]) {
    for(let i=0;i<52;i++) {
      const z0=between(-142,142), x0=sign*choose([28.5,31.91,33.6,36.1,38.42,42,46])
      for(let k=0,n=between(4,19);k<n;k++) {
        const z=z0+between(-7,7),x=x0+between(-2.3,2.3)*random()
        const grate=Math.abs(Math.abs(x)-31.9)<1.61
        const h=grate?-.045:height(x,z)
        if (h< -2.45) continue
        const size=between(.55,1.78)
        if (random()<.73) leaf(x,z,h+.055,size)
        else {
          const g=new T.DodecahedronGeometry(.34*size,0)
          g.scale(1,.48,.71).rotateY(random()*tau).translate(x,h+.044,z)
          add(g,choose(stone),organic,h-.09)
        }
      }
    }
  }
  function batch(data,name,metalness,dry,wet) {
    const positions=[],colors=[]
    for(let i=0;i<data.length;i+=6) {
      positions.push(data[i],data[i+1],data[i+2])
      colors.push(data[i+3],data[i+4],data[i+5])
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.computeVertexNormals()
    const m=new MeshStandardNodeMaterial({vertexColors:true,metalness,side:T.DoubleSide})
    m.roughnessNode=mix(dry,wet,surface.terrainWet)
    const mesh=new T.Mesh(g,m)
    mesh.castShadow=mesh.receiveShadow=true
    mesh.name=name
    root.add(mesh)
  }
  batch(organic,'yard.runoff',.045,.86,.51)
  batch(metal,'yard.repair',.55,.7,.34)
  return {
    root,
    dispose() {
      root.removeFromParent()
      for(const mesh of root.children) {mesh.geometry.dispose();mesh.material.dispose()}
      root.clear()
    },
  }
}
