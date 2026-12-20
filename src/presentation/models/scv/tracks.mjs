// SCV 01. Coordinates in metres in the unscaled rig. The shoe pivot follows
// a closed, tangent-continuous path. Its local +Y faces out of the belt.
const rear=-.691, front=.449, nose=.759
const radius=.199, small=.136, axle=.257
const rise=radius-small, ramp=nose-front, slope=2*Math.atan(rise/ramp)
const top=nose-rear
const endNose=top+small*(Math.PI-slope)
const endRamp=endNose+ramp
const endFront=endRamp+radius*slope
const endFloor=endFront+front-rear
const length=endFloor+Math.PI*radius
const count=28
const axles=[rear,-.311,.069,front,nose]
export const trackSpec={count,pitch:length/count,axles,axle,radius,small,rise,offset:.69}

function shoeAt(link,s){
  let angle,z,y
  if(s<top){
    z=rear+s
    y=axle+radius
    angle=0
  }else if(s<endNose){
    angle=(s-top)/small
    z=nose+small*Math.sin(angle)
    y=axle+rise+small*Math.cos(angle)
  }else if(s<endRamp){
    angle=Math.PI-slope
    z=front+radius*Math.sin(slope)+(endRamp-s)*Math.cos(slope)
    y=axle-radius*Math.cos(slope)+(endRamp-s)*Math.sin(slope)
  }else if(s<endFront){
    angle=Math.PI-(endFront-s)/radius
    z=front+radius*Math.sin(angle)
    y=axle+radius*Math.cos(angle)
  }else if(s<endFloor){
    z=front-(s-endFront)
    y=axle-radius
    angle=Math.PI
  }else{
    angle=Math.PI+(s-endFloor)/radius
    z=rear+radius*Math.sin(angle)
    y=axle+radius*Math.cos(angle)
  }
  // The pad is a rigid plate. On entry and exit the first point to touch
  // is a corner of its raised grouser rather than the centre of the link.
  if(y<.09)y=Math.max(y,.0445*Math.abs(Math.sin(angle))-.058*Math.cos(angle))
  link.position.set(0,y,z)
  link.rotation.x=angle
}

const units=new WeakMap()
function lookup(rig,side){
  const part=name=>{
    const object=rig.getObjectByName(name)
    if(!object)throw Error('SCV 履带缺少 '+name)
    return object
  }
  const wheels=axles.map((_,i)=>part('Wheel_'+side+'_'+i))
  const links=Array.from({length:count},(_,i)=>part('Shoe_'+side+'_'+i))
  return {wheels,links}
}

function advance({wheels,links},distance){
  const phase=(distance%length+length)%length
  for(let i=0;i<count;i++)shoeAt(links[i],(phase+i*trackSpec.pitch)%length)
  for(let i=0;i<wheels.length;i++)wheels[i].rotation.x=(distance/(i===4?small:radius))%(2*Math.PI)
}

// Absolute signed travel per track. Build poses, scrubbing, pause and
// differential turns share the same parameterization. +Z is forward.
export function poseTracks(rig,left,right){
  let unit=units.get(rig)
  if(!unit){
    unit={left:lookup(rig,'L'),right:lookup(rig,'R')}
    units.set(rig,unit)
  }
  advance(unit.left,left)
  advance(unit.right,right)
}
