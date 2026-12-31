// The opening, distant city and shell paths stay in armory space during the orbit.
import * as T from 'three'
import {barrage} from './raynor-barrage.mjs'

function skyline(room,wall){
  // Keep the original skyline straight behind the batteries. The wings
  // curve around the bay so an oblique view still has a distant horizon.
  const g=new T.PlaneGeometry(144,120,144,32)
  const {position,uv}=g.attributes,colors=[]
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i)
    const side=Math.abs(x),angle=Math.max(0,side-26)/32
    if(angle>0){
      position.setX(i,Math.sign(x)*(26+32*Math.sin(angle)))
      position.setZ(i,32*(1-Math.cos(angle)))
    }
    const u=side<=22?x:Math.sign(x)*(22+(side-22)*.38)
    uv.setXY(i,.5+u/82,T.MathUtils.clamp(.5+y/41,.001,.999))
    const value=(1-.48*T.MathUtils.smoothstep(side,30,72))*(1-.9*T.MathUtils.smoothstep(Math.abs(y),20,30))
    colors.push(value,value,value)
  }
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const back=new T.Mesh(g,new T.MeshBasicMaterial({map:wall,vertexColors:true,fog:false}))
  back.position.set(0,14.4,-54)
  room.add(back)
}

function blastDoor(room,sidewall){
  // Armour, braces, lamp recesses and the flight deck railing in two draws.
  const metal=new T.MeshStandardMaterial({map:sidewall,metalness:.47,roughness:.68})
  const lights=new T.MeshBasicMaterial({color:0xffac5a,fog:false})
  lights.color.multiplyScalar(3.2)
  const cube=new T.BoxGeometry()
  // Use the worn plate of the original hatch for the exposed steel ribs.
  const atlas=cube.attributes.uv
  for(let i=0;i<atlas.count;i++)atlas.setXY(i,.41+.19*atlas.getX(i),.26+.30*atlas.getY(i))
  const frame=new T.InstancedMesh(cube,metal,144)
  const strip=new T.InstancedMesh(cube,lights,36)
  frame.count=strip.count=0
  const tr=new T.Object3D(),tint=new T.Color()
  function block(x,y,z,w,h,d,angle,paint){
    const mesh=paint?frame:strip
    tr.position.set(x,y,z)
    tr.rotation.z=angle
    tr.scale.set(w,h,d)
    tr.updateMatrix()
    mesh.setMatrixAt(mesh.count,tr.matrix)
    if(paint)mesh.setColorAt(mesh.count,tint.setHex(paint).multiplyScalar(5.4))
    mesh.count++
  }
  // Retain the hydraulic jacks and ammunition racks at the sides of the old
  // room. Its sealed centre panel no longer covers the valley.
  const lining=new T.MeshBasicMaterial({map:sidewall,color:0xb7c8da,fog:false})
  // The inner faces meet the rack edges at right angles. Their backs face
  // away from the set, leaving the near side open to the orbiting camera.
  const wing=new T.PlaneGeometry(84,45)
  const panel=wing.attributes.uv
  for(let i=0;i<panel.count;i++)panel.setY(i,.20+.8*panel.getY(i))
  for(const s of [-1,1]){
    const bulkhead=new T.Mesh(wing,lining)
    bulkhead.rotation.y=-s*Math.PI/2
    bulkhead.position.set(s*48.8,22.49,29.2)
    room.add(bulkhead)
    const face=new T.PlaneGeometry(22,38)
    const uv=face.attributes.uv
    for(let i=0;i<uv.count;i++){
      uv.setXY(i,(s<0?0:.726)+uv.getX(i)*.274,.20+.8*uv.getY(i))
    }
    const rack=new T.Mesh(face,lining)
    rack.position.set(s*38,18.95,-12.7)
    room.add(rack)
    block(s*58,15,-18,61,43,4,0,0x101519)
    block(s*26.4,15,-14.5,3.8,33,5,0,0x29303b)
    block(s*24.6,14,-13.5,.39,29,2.5,0,0x54545a)
    block(s*23.2,26.5,-14.2,2,13,3,s*.74,0x292c35)
    block(s*22.3,26.2,-13.6,.34,12,2.3,s*.74,0x5c5450)
    for(let j=0;j<6;j++){
      const y=2.45+j*4.8
      block(s*26.5,y,-11.8,3.1,4.53,1.1,0,0x232a31)
      block(s*25.45,y,-11.15,.24,4.2,.23,0,0x525050)
      block(s*26.45,y,-11.23,1.3,2,.32,0,0x0f151c)
      for(let k=-1;k<=1;k++)block(s*26.45,y+.5*k,-11.04,.8,.13,.14,0,0x596066)
      if(j%2===0)block(s*24.8,y,-11.8,.14,1.75,.12,0)
    }
  }
  block(0,31,-15,55,3.4,4.4,0,0x1c2632)
  for(let i=-5;i<=5;i++){
    const x=i*4
    block(x,1.9,-17,.28,3.8,.38,0,0x2b343e)
    block(x,3.8,-17,.6,.36,.56,0,0x4f4a42)
    block(x,3.99,-17,.28,.08,.21,0)
  }
  for(const y of [.58,2,3.72])block(0,y,-17,51,.19,.23,0,0x403f42)
  frame.receiveShadow=true
  room.add(frame,strip)
}

export function battlefront(room,wall,art){
  skyline(room,wall)
  blastDoor(room,art.sidewall)
  return barrage(room,art)
}
