// The inn has drifted into a belt of torn-out, still-inhabited fragments.
// The trajectories are staging paths. Every hull, flier and building comes
// from the project GLB collection. No traffic from the port is instantiated.
import * as T from 'three'
import {riftSky} from './rift-sky.mjs'
import {addFragments} from './adrift.mjs'

function encounters(kit){
  const fleet=[]
  const {sin,cos,atan2,PI}=Math
  // Elliptic depth excursions and independent banks, including opposite
  // traffic behind the nearest cruiser. Resets occur far outside the panes.
  function crossing(id,clip,size,z,y,x0,velocity,amplitude,span,bank,phase=0,slope=0){
    const object=kit.collection.place(kit.stage,id,size,clip,{phase})
    const side=Math.sign(velocity)
    fleet.push(t=>{
      const x=T.MathUtils.euclideanModulo(x0+t*velocity+span/2,span)-span/2
      const a=phase*2*PI+x*.176
      const b=a*.61+2.1
      const h=y+amplitude*sin(a)+slope*x
      const d=z+1.09*sin(b)
      object.position.set(x,h,d)
      const dh=.176*amplitude*cos(a)+slope,dd=.117*cos(b)
      object.rotation.set(-atan2(side*dh,Math.hypot(1,dd)),atan2(side,side*dd),bank+.13*cos(a*.84),'YXZ')
    })
  }
  crossing('battlecruiser','Walk',5.46,-7.25,-.49,-4.29,1.28,.61,48,-.29,.42,.086)
  crossing('banshee','Walk',2.39,-4.09,.26,17.81,-3.49,.81,43,.23,.59,-.116)
  crossing('carrier','Walk 01',6.26,-17.29,1.69,6.97,-1.38,.99,71,.3,.27,-.081)
  crossing('overlord','Walk',3.83,-20.5,-2.05,-8.73,.641,.45,75,-.17,.65,.058)
  crossing('command_center','Fly Walk',4.54,-24.49,1.3,11.4,-.595,.81,88,.17,.2,.13)
  // A pair of scouts banks through a cloud of smaller winged predators.
  for(let j=0;j<2;j++)for(const side of [-1,1]){
    crossing('phoenix','Walk',2.54-.32*j,-10.71-1.67*j,1.45-.62*j,
      (side===1?-12.06:15)-j*2.49,3.89,.68,54,-.58,.1+j*.08,.09)
  }
  for(let j=0;j<5;j++){
    crossing('mutalisk','Walk',2.15-(j%3)*.19,-14.21+(j%2)*1.02,-1.46+.55*cos(j*4),
      9.08+j*1.95,-2.61,.54,62,.09,j*.173,-.064)
  }
  return t=>{for(const step of fleet)step(t)}
}

export function riftWorld(kit){
  const scene=new T.Scene()
  scene.background=new T.Color(0x050b11)
  scene.fog=new T.FogExp2(0x23323a,.0092)
  const stage=new T.Group()
  scene.add(stage)
  const side=new T.DirectionalLight(0xffceb0,2.33)
  side.position.set(-12,6,5)
  const edge=new T.DirectionalLight(0x88eaff,3)
  edge.position.set(8,4,-9)
  const soft=new T.HemisphereLight(0xaec8d8,0x916a5f,.77)
  const pulse=new T.PointLight(0xff9857,0,47,2)
  pulse.position.set(-6,4,-23)
  scene.add(side,edge,soft,pulse)
  const local={...kit,stage}
  const sky=riftSky(scene)
  // The opening sees the star field before the second wave of assets is needed.
  let islands,flight
  return {scene,populate(){
    islands=addFragments(local,kit.collection.place)
    flight=encounters(local)
  },update(t){
    const swell=Math.pow(.5+.5*Math.sin(.77*t-.44*Math.sin(1.2*t)),5)
    pulse.intensity=75+swell*236
    edge.intensity=2.63+.34*Math.sin(.46*t)+.73*swell
    sky(t);islands?.(t);flight?.(t)
  }}
}
