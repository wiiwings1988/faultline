// The seat, lip and floor level match the main hangar. The inlaid stone
// disc and its occupant share a transform inside the fixed outer bearing.
import * as T from 'three'
import {collar,segments,PAD_RADIUS,PAD_TOP} from './pad.mjs'

const styles = {
  wc_human:    {slab:0xabbacf, band:0x203557, trim:0xe9b564, gem:0x59baff, n:8},
  wc_orc:      {slab:0xd0a482, band:0x592117, trim:0xbd7442, gem:0xff6321, n:10},
  wc_undead:   {slab:0x759eb3, band:0x172733, trim:0x89a5b0, gem:0x50fac6, n:8},
  wc_nightelf: {slab:0x98acd3, band:0x382e58, trim:0xded4bc, gem:0xbd8aff, n:6},
}

// Raised inlay cut from a different profile for each race, laid on the
// rotating face. The crescent's two curves share the same tip vertices.
function ornament(race) {
  const shape = new T.Shape()
  if (race==='wc_nightelf') {
    shape.moveTo(-1.05,.54)
    shape.bezierCurveTo(-.92,-1.14,.92,-1.14,1.05,.54)
    shape.bezierCurveTo(.44,-.28,-.44,-.28,-1.05,.54)
  } else {
    const outline = {
      wc_human:[[0,1.03],[.34,.35],[.22,.1],[.88,.39],[.59,-.15],[.22,-.2],[0,-.66],[-.22,-.2],[-.59,-.15],[-.88,.39],[-.22,.1],[-.34,.35]],
      wc_orc:[[-.94,.62],[-.18,.16],[0,.84],[.18,.16],[.94,.62],[.45,-.28],[0,-.65],[-.45,-.28]],
      wc_undead:[[0,1.08],[.18,.24],[.73,.48],[.27,-.08],[0,-.66],[-.27,-.08],[-.73,.48],[-.18,.24]],
    }[race]
    for (const [i,[x,y]] of outline.entries()) {
      if (i===0) shape.moveTo(x,y)
      else shape.lineTo(x,y)
    }
  }
  shape.closePath()
  return new T.ExtrudeGeometry(shape,{depth:.025,bevelThickness:.022,bevelSize:.022,bevelSegments:1})
    .rotateX(-Math.PI/2)
}

function around(root,geometry,material,n,r,y) {
  const batch = new T.InstancedMesh(geometry,material,n)
  const matrix = new T.Matrix4()
  for (let i=0;i<n;i++) {
    const angle = 2*Math.PI*i/n
    matrix.makeRotationY(angle).setPosition(r*Math.sin(angle),y,r*Math.cos(angle))
    batch.setMatrixAt(i,matrix)
  }
  batch.receiveShadow = true
  root.add(batch)
}

function shade(parent,diameter,y,core,opacity) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')
  const wash = ctx.createRadialGradient(64,64,0,64,64,64)
  wash.addColorStop(0,'#000')
  wash.addColorStop(core,'#000c')
  wash.addColorStop(1,'#0000')
  ctx.fillStyle = wash
  ctx.fillRect(0,0,128,128)
  const mesh = new T.Mesh(new T.PlaneGeometry(diameter,diameter).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,opacity,depthWrite:false}))
  mesh.position.y = y
  parent.add(mesh)
}

export function createCommanderPad(scene,race,stone) {
  const {slab,band,trim,gem,n} = styles[race]
  const rotor = new T.Group()
  rotor.position.y = PAD_TOP
  scene.add(rotor)
  const enamel = new T.MeshStandardMaterial({color:band,roughness:.48,metalness:.34})
  const edge = new T.MeshStandardMaterial({color:trim,roughness:.36,metalness:.79})
  const joint = new T.MeshStandardMaterial({color:0x19181c,roughness:.68,metalness:.43})
  const light = new T.MeshStandardMaterial({color:gem,emissive:gem,roughness:.28,metalness:.23})

  // Stationary foot, bevels, recessed channel and polished retaining blocks.
  shade(scene,27,.004,.84,.83)
  collar(scene,joint,[[11.3,-.05],[PAD_RADIUS,.06],[PAD_RADIUS,.19],[11.5,.49],
    [11.35,.65],[10.33,.65],[10.19,.53],[10.19,.36],[9.7,.36]])
  collar(scene,edge,[[PAD_RADIUS+.01,.09],[PAD_RADIUS+.01,.18],[11.68,.23]])
  collar(scene,edge,[[11.53,.48],[11.36,.68],[11.22,.68]])
  collar(scene,enamel,[[11.22,.66],[10.46,.66]])
  segments(scene,light,[11.55,.47],[11.73,.24],n*2,.79,.014)
  segments(scene,edge,[10.51,.675],[11.13,.675],n*4,.73,.024)
  around(scene,new T.OctahedronGeometry(.54).scale(1.14,.56,.86),edge,n,11.4,.47)
  around(scene,new T.OctahedronGeometry(.3).scale(1.15,.72,1.12),light,n,11.64,.5)

  // Profile coordinates here are relative to the same support as the soles.
  const face = new T.Mesh(new T.CircleGeometry(9.96,128).rotateX(-Math.PI/2),
    new T.MeshStandardMaterial({color:slab,map:stone,bumpMap:stone,bumpScale:.18,roughness:.64,metalness:.07}))
  face.receiveShadow = face.castShadow = true
  rotor.add(face)
  collar(rotor,edge,[[10.07,-.58],[10.07,-.15],[9.95,.008],[9.8,.008]])
  collar(rotor,enamel,[[9.79,.01],[7.95,.01]])
  collar(rotor,edge,[[7.96,.018],[7.78,.018]])
  collar(rotor,edge,[[6.65,.012],[6.56,.012]])
  segments(rotor,light,[7.54,.02],[7.69,.02],n,.87)
  segments(rotor,edge,[7.93,.024],[9.73,.024],n,.016,.05)
  around(rotor,ornament(race),edge,n,8.91,.018)
  around(rotor,new T.OctahedronGeometry(.21).scale(1,.41,1.7),light,n,9.39,.076)
  shade(rotor,16,.034,.26,.47)

  return {rotor,update(t,turn) {
    rotor.rotation.y = turn
    light.emissiveIntensity = .54+.11*Math.sin(t*1.8)
  }}
}
