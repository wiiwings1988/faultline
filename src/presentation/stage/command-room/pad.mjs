import * as T from 'three'

const TAU = 2 * Math.PI
export const PAD_TOP = .88
export const PAD_RADIUS = 11.74
const up = (a,b,p) => T.MathUtils.smoothstep(p,a,b)
const metal = (color,roughness=.46,metalness=.8) =>
  new T.MeshStandardMaterial({color,roughness,metalness})

function add(root,geometry,material) {
  const object = new T.Mesh(geometry,material)
  object.receiveShadow = true
  root.add(object)
  return object
}

export function collar(root,mat,profile) {
  const points=profile.map(([r,y])=>new T.Vector2(r,y))
  return add(root,new T.LatheGeometry(points,128),mat)
}

// Build an entire series of inclined glass lenses or angled safety stripes
// as a single mesh. Both radii have their own elevation and angular offset.
export function segments(root,mat,inner,outer,n,fill,skew=0,offset=0) {
  const v=[],indices=[],step=TAU/n, divisions=Math.ceil(128/n)
  for(let i=0;i<n;i++){
    const base=v.length/3
    for(let j=0;j<=divisions;j++){
      const a=offset+(i+.5+fill*(j/divisions-.5))*step
      v.push(inner[0]*Math.sin(a),inner[1],inner[0]*Math.cos(a),
        outer[0]*Math.sin(a+skew),outer[1],outer[0]*Math.cos(a+skew))
      const k=base+j*2
      if(j)indices.push(k-2,k-1,k,k,k-1,k+1)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(v,3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return add(root,geo,mat)
}

function clamps(root) {
  const iron=metal(0x68645a,.43)
  const bar=new T.InstancedMesh(new T.BoxGeometry(1.32,.16,.98),iron,12)
  const studs=new T.InstancedMesh(new T.CylinderGeometry(.115,.14,.084,6),metal(0xbdb093,.31),24)
  const m=new T.Matrix4()
  for(let i=0;i<12;i++){
    const a=i*TAU/12
    m.makeRotationY(a).setPosition(10.79*Math.sin(a),.733,10.79*Math.cos(a))
    bar.setMatrixAt(i,m)
    for(let j=0;j<2;j++){
      const b=a+(j-.5)*.074
      m.makeRotationY(b).setPosition(10.79*Math.sin(b),.84,10.79*Math.cos(b))
      studs.setMatrixAt(2*i+j,m)
    }
  }
  bar.receiveShadow=studs.receiveShadow=true
  root.add(bar,studs)
}

const motifs={
  terran:{color:0xffab43, count:16, fill:.64, skew:.018},
  zerg:{color:0xe54739, count:9, fill:.76, skew:-.084},
  protoss:{color:0x4ce9ff, count:6, fill:.9, skew:.012},
}

export function createPad(parent,side,material) {
  const wall=metal(0x272a2b,.54),edge=metal(0x736e62,.36)
  const team=side===0 ? 0x489cc9 : 0xe5724c
  const lens=metal(team,.22,.22)
  lens.emissive.setHex(team)
  const enamel=metal(0x241e17,.56,.42)
  const lift=new T.Group()
  parent.add(lift)
  // Fixed bearing, countersunk sleeve, exposed rim and painted hazard band.
  add(parent,new T.CircleGeometry(10.2,128).rotateX(-Math.PI/2),metal(0x080b0e)).position.y=.014
  collar(parent,wall,[[11.3,-.14],[11.72,.06],[11.72,.21],[11.54,.52],[11.28,.68],
    [10.22,.68],[10.06,.53],[10.06,.005]])
  collar(parent,edge,[[PAD_RADIUS,.06],[PAD_RADIUS,.174],[11.71,.197]])
  collar(parent,edge,[[11.558,.529],[11.29,.699],[11.18,.699]])
  collar(parent,enamel,[[11.17,.698],[10.37,.698]])
  segments(parent,lens,[11.56,.52],[11.74,.211],12,.81,.016)
  segments(parent,metal(0xc9963e,.6,.25),[10.42,.71],[11.15,.71],72,.48,.049)
  clamps(parent)

  // The moving platform is a separate mesh; its planar UVs keep the source
  // deck's radial beams, tread, vent normal map and hot grate in registration.
  const grate=material?.clone() ?? metal(0x484c50,.52)
  const pit=metal(0x171a1e,.39,.29)
  const accent=metal(0xd89d6a,.31,.19)
  add(lift,new T.CircleGeometry(9.41,128).rotateX(-Math.PI/2),grate)
  collar(lift,edge,[[9.91,-1.36],[9.91,-.23],[9.78,-.07],[9.41,0]])
  collar(lift,pit,[[8.89,.012],[8.31,.012]])
  segments(lift,lens,[9.43,.014],[9.73,-.035],12,.69,.017)
  const glyphs=Object.entries(motifs).map(([name,m])=>[name,
    segments(lift,accent,[8.39,.027],[8.78,.027],m.count,m.fill,m.skew)])
  lift.position.y=PAD_TOP

  return {update(race,p,t){
    const config=motifs[race]??motifs.terran
    const phase=t*(race==='zerg'?3.78:1.95)+side*1.4
    const breath=(.5+.5*Math.sin(phase))**(race==='zerg'?3:1)
    const lock=up(.64,.74,p)*(1-up(.74,.98,p))
    const deploy=race==='terran'?up(.06,.74,p):1
    lift.position.y=PAD_TOP-1.16*(1-deploy)
    lens.emissiveIntensity=.59+.13*breath+1.4*lock
    accent.emissive.setHex(config.color)
    accent.emissiveIntensity=.26+.27*breath+1.04*lock
    grate.emissiveIntensity=.67+.18*breath+.43*lock
    for(const [name,pattern] of glyphs){
      pattern.visible=name===race
      if(name==='protoss')pattern.rotation.y=(side?-1:1)*(.15*t+1.05*up(.18,.8,p))
    }
  }}
}
