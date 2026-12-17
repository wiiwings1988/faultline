import {CylinderGeometry, ExtrudeGeometry, Shape, SphereGeometry, TorusGeometry} from 'three'
import {pack} from './geometry.mjs'

// Rest poses face up. Keep the torn edge, pale metal and dark undersuit
// separate even when the whole fragment is only a few pixels across.
const iron=0x57606a, edge=0xb7b8ad, rubber=0x25232a, paint=0xc27c2d
const tissue=0x9e1821, cut=0xd33b35, clot=0x530e18, bone=0xead2ad

function plate(outline,base,depth,bevel=.1) {
  const path=new Shape()
  path.moveTo(outline[0][0],-outline[0][1])
  for(const [x,z] of outline.slice(1)) path.lineTo(x,-z)
  path.closePath()
  return new ExtrudeGeometry(path,{
    depth,bevelEnabled:bevel>0,bevelSize:bevel,bevelThickness:bevel,bevelSegments:1
  }).rotateX(-Math.PI/2).translate(0,base,0)
}

function lobe(x,y,z,rx,ry,rz) {
  return new SphereGeometry(1,8,5).scale(rx,ry,rz).translate(x,y,z)
}

function cuff(x,length,left,right) {
  return new CylinderGeometry(right,left,length,9).rotateZ(-Math.PI/2).translate(x,0,0)
}

function helmet() {
  const shell=[[-4,0],[-3.5,-2.8],[-1.8,-4],[1,-4],[3.6,-2.5],[4,0],[2.5,-.5],
    [3.4,1.2],[1.6,.6],[1.1,3.7],[-1.7,3.7],[-3.6,2.1]]
  return pack([
    [lobe(-.3,.1,-.3,3.9,2.5,3.8),iron],
    [plate(shell,.2,1.8,.23),edge],
    [plate([[-3.9,-1.3],[3.3,-1.3],[2.7,.4],[1.6,.1],[.6,1.6],[-2.6,1.3]],2,1),rubber],
    [plate([[-3.2,-.8],[2.7,-.8],[1.5,-.3],[.6,.5],[-2.5,.3]],3,.18,.05),0xc55d1a],
    [plate([[-2.2,1.3],[.6,1.5],[1.3,3.6],[-1.7,3.8]],2,.6),iron],
    [new CylinderGeometry(1.5,1.6,1.7,8).translate(-3.5,1.1,.5),iron],
    [new CylinderGeometry(.9,.9,.4,8).translate(-3.5,2,.5),rubber]
  ])
}

function arm() {
  const parts=[
    [lobe(-4.6,0,0,2.6,1.7,1.8),tissue],
    [lobe(-5.5,.6,.8,1.6,1.3,1),cut],
    [cuff(-6.6,2.7,.42,.63).rotateY(.09),bone],
    [cuff(-2,5.4,2,1.55),iron],
    [cuff(-4.1,.75,2.2,2.2),rubber],
    [cuff(-.1,.8,1.95,1.95),edge],
    [lobe(1.9,0,0,2.3,1.2,2),rubber],
    [plate([[.6,-1.3],[3.2,-1.6],[3.8,.8],[2.6,1.5],[.6,1.2]],.65,.55),iron],
    [lobe(2.4,0,0,1.55,.68,.7).rotateY(-.7).translate(1,.3,.5),rubber]
  ]
  for(let i=0;i<4;i++) {
    const z=i-1.5
    parts.push([lobe(0,0,0,1.8-.19*Math.abs(z),.59,.45)
      .rotateY(-z*.14).translate(4.35,.1,z),rubber])
  }
  return pack(parts)
}

function boot() {
  return pack([
    [lobe(-5,.1,-.2,2.4,2,2.2),tissue],
    [lobe(-6,.6,-1.1,1.8,1.4,1.15),cut],
    [cuff(-6.8,2.7,.52,.74).rotateY(-.1),bone],
    [cuff(-1.9,5.1,2.4,2.1),iron],
    [cuff(-4.2,.72,2.6,2.55),edge],
    [cuff(.4,1.4,2.22,2.22),rubber],
    [plate([[.7,-2.1],[4.2,-2.1],[4.1,5.5],[2.2,5.7],[.3,4.6],[1.3,2.1],[.5,1]],-1.55,3,.27),iron],
    [plate([[3.7,-2.4],[5,-2.4],[4.7,5.7],[3.5,5.7],[3.7,2.2],[4,.9]],-1.8,3.6),rubber],
    [plate([[.7,3],[3.6,3.6],[3.5,5.8],[1.6,5.7],[.25,4.4]],-1.7,3.4,.2),edge],
    [new CylinderGeometry(1.45,1.5,1,8).translate(2.1,1.3,-.3),rubber]
  ])
}

function ribs() {
  const parts=[
    [plate([[-5,-2.7],[-2,-3.6],[.6,-3],[3.5,-3.7],[4.6,-1],[3,.4],[3.8,2],
      [1.2,1.6],[-1,3.4],[-1.6,1.6],[-4.2,2]],-1.15,1.75,.28),clot],
    [lobe(-1,.6,-.4,3.7,1.6,2.7),tissue],
    [lobe(2.8,.45,-1,2.1,1.4,1.7),cut],
    [lobe(-4,1,-.7,1.25,1.1,2.5),cut]
  ]
  for(let i=0;i<3;i++) {
    const rib=new TorusGeometry(3.2-i*.25,.43,5,7,2.35-i*.12)
    parts.push([rib.rotateX(1.14).rotateY(.9).translate(i*2.1-5.6,1.1,.4),bone])
  }
  return pack(parts)
}

// Both halves share the same chipped ochre finish and exposed silver edge.
function housing() {
  return pack([
    [plate([[-6,-2.1],[3.7,-2.1],[6,-1.2],[3.8,-.7],[5,.4],[2.8,.9],[4.4,2.3],[-5,2.3],[-6,1]],-1.2,2.3),edge],
    [plate([[-6,-1.9],[3.5,-1.9],[2.2,-.8],[3.4,.4],[1.3,2.2],[-5,2.2],[-6,1]],1,.45),iron],
    [plate([[-5.1,-1.9],[-2.4,-1.9],[-3.6,2.2],[-4.9,2.2],[-5.7,1.1]],1.5,.3),paint],
    [plate([[-2,-1.2],[1.7,-1.2],[.6,.36],[-2.5,.36]],1.5,.2),rubber],
    [cuff(-5.7,1.8,1.7,1.7),rubber],
    [cuff(-6.6,.42,1.67,1.67),edge]
  ])
}

function grip() {
  const parts=[
    [plate([[-4,-4],[1.5,-4],[3,-4.8],[2.6,-3],[4.6,-2.3],[2.6,-1],[.6,-.6],
      [-.6,4.7],[-4,4.3],[-2.8,-.7],[-4.2,-1.3]],-1.25,2.5),iron],
    [plate([[-4,-3.9],[1.3,-3.9],[.1,-1.4],[-3.9,-1.4]],1.2,.35),paint],
    [plate([[1.6,-2.2],[3.9,-2.2],[2.3,-1.2],[.9,-1.1]],1.22,.2,.04),edge]
  ]
  for(let z=0;z<4;z++) {
    const x=-2.85-.24*z
    parts.push([plate([[x,z],[x+3.3,z+.4],[x+3.1,z+1],[x-.18,z+.6]],1.2,.42,.04),rubber])
  }
  return pack(parts)
}

export function humanParts() {
  return [
    {name:'HumanHelmet',geometry:helmet(),hard:true},
    {name:'HumanForearm',geometry:arm(),hard:false},
    {name:'HumanBoot',geometry:boot(),hard:false},
    {name:'HumanRibs',geometry:ribs(),hard:false},
    {name:'HumanHousing',geometry:housing(),hard:true},
    {name:'HumanGrip',geometry:grip(),hard:true}
  ]
}
