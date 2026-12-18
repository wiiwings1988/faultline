// Authoring only. World-space constraints are solved here; the match reads
// only local translations and rotations of the existing S01 rigid joints.
import {Euler,MathUtils,Quaternion,Vector3} from 'three'
import {RIFLE_PULSES} from '../../../../src/presentation/models/marine/flash.mjs'
import {pauldron11} from '../../../../src/presentation/models/marine/pauldron11.mjs'

const lengths={Idle:2.8,Walk:.68,Basic:.85,Fall:1.1}
const sides=['R','L']
const {sin,cos,PI,sqrt}=Math
const {smoothstep:ease,lerp}=MathUtils
const v=(...xyz)=>new Vector3(...xyz)
const down=v(0,-1,0)
const rot=(pitch,yaw=0,roll=0)=>new Quaternion().setFromEuler(new Euler(pitch,yaw,roll,'YXZ'))
const world=node=>node.getWorldPosition(v())
const bearing=node=>node.getWorldQuaternion(new Quaternion())
const face=(node,q)=>node.quaternion.copy(bearing(node.parent).invert().multiply(q))

// Bend the two links on their shared circle, using a stable outward pole.
// Each shell retains its axial bearing relative to the torso or foot.
function limb(a,b,length1,length2,goal,pole,frame,rest){
  const start=world(a),dir=goal.clone().sub(start)
  const d=dir.length()
  if(d<=Math.abs(length1-length2)||d>length1+length2+.00001)
    throw Error('超出关节可达范围 '+a.name+' '+d)
  dir.normalize()
  const along=(d*d+length1*length1-length2*length2)/(2*d)
  const offset=sqrt(Math.max(0,length1*length1-along*along))
  const joint=start.clone().addScaledVector(dir,along)
    .addScaledVector(pole.projectOnPlane(dir).normalize(),offset)
  function link(node,from,to){
    const basis=frame.clone().multiply(rest[node.name])
    const turn=new Quaternion().setFromUnitVectors(down.clone().applyQuaternion(basis),to.clone().sub(from).normalize())
    face(node,turn.multiply(basis))
  }
  link(a,start,joint)
  link(b,joint,goal)
}

// Convert impulse times into a fast receiver kick and a delayed load on
// the chest. No motion before ignition or residual motion after recovery.
function pulse(t,peak,end){
  return ease(t,0,peak)*(1-ease(t,peak,end))
}

function movement(name,t){
  const phase=t/lengths[name],angle=2*PI*phase
  const run=Number(name==='Walk'),fire=Number(name==='Basic'),loss=Number(name==='Fall')
  const breath=name==='Idle'?sin(angle):0
  const swing=run*sin(angle),twist=run*cos(angle-2*PI*.035),load=run*cos(2*angle-1.86)
  const hit=loss*pulse(t,.075,.26),buckle=loss*ease(t,.045,.38)
  // The back of the radiator reaches the floor at the 08 impact time.
  const tip=loss*ease(t,.21,.77),fall=tip*tip
  const settle=loss*pulse(t-.77,.045,.18)
  let recoil=0,brace=0
  if(fire)for(const instant of RIFLE_PULSES){
    recoil+=pulse(t-instant,.018,.102)
    brace+=pulse(t-instant,.054,.148)
  }
  return {t,phase,breath,run,fire,loss,swing,twist,load,hit,buckle,fall,settle,recoil,brace}
}

function step(profile,h){
  const {bones:b,orientation,leg}=profile
  const {run,fire,phase,t,buckle,loss}=h
  const goals=[]
  for(const s of sides){
    const k=s==='R'?-1:1
    // The field advances one full cycle per 43 world units at 14 units/m.
    // During stance the foot travels backwards at exactly that speed.
    const u=(phase+(k===1?.5:0)+.965)%1,contact=.34
    const swing=Math.max(0,(u-contact)/(1-contact))
    const stride=(43/14)*(contact/2-u+ease(swing,0,1))
    const slide=loss*ease(t,.29+.038*k,.836+.04*k)
    // A long armoured toe already raises the ankle as it rolls off the
    // ground. Unwind it earlier in recovery so the knee clears the rifle.
    const pitch=run*(-.094*(1-ease(u,0,.049))+.37*ease(u,.218,contact)
      +.30*sin(PI*swing)-.464*ease(swing,.18,1))-1.267*slide
    const yaw=k*(.102+.19*fire+.126*slide-.082*run)
    // The tapered 11 tread has a wider return 6 mm above the ground pads.
    // Use whichever edge is supporting the boot during heel and toe roll.
    const edge=pitch>0?.475:.374,rim=pitch>0?.493:.387
    const ankle=Math.max(leg.sole*cos(pitch)+edge*Math.abs(sin(pitch)),
      (leg.sole-.006)*cos(pitch)+rim*Math.abs(sin(pitch)))
    // Track just outside the hip line while moving. The braced pose still
    // plants wider to take recoil. Do not change the forward stride.
    const track=lerp(.524*profile.width+.042*fire+.055*slide,.305,run)
    const foot=v(k*track,
      ankle+.124*run*sin(PI*swing)**2,
      lerp(.028+.229*k*fire,stride,run)+slide*(.585-.026*k))
    const thigh=b['BoneLeg'+s],hip=world(thigh)
    const reach=(leg.thigh+leg.shin-.001)**2-(foot.x-hip.x)**2-(foot.z-hip.z)**2
    b.Root.position.y+=Math.min(0,foot.y+sqrt(Math.max(0,reach))-hip.y)
    goals.push({s,k,foot,thigh,pitch,yaw})
  }
  for(const {s,k,foot,thigh,pitch,yaw} of goals){
    const pole=v(k*(.018+.012*run+.30*fire+.47*buckle),.05,1)
    limb(thigh,b['BoneCalf'+s],leg.thigh,leg.shin,foot,pole,rot(0,yaw-k*.102),orientation)
    face(b['BoneFoot'+s],rot(pitch,yaw))
  }
}

// Both palms belong to one rigid receiver. Move the trigger wrist towards
// the midpoint of the two reach spheres just enough to fit their overlap.
function placeReceiver(wrist,right,left,delta,reach){
  const span=left.clone().sub(delta).sub(right)
  const center=right.clone().addScaledVector(span,.5)
  const ray=wrist.sub(center),distance=ray.length()
  if(!distance)return center
  ray.normalize()
  const along=Math.abs(ray.dot(span))*.5
  const available=reach*reach-.25*span.lengthSq()
  if(available<0)throw Error('双手握距与肩线不相容')
  return center.addScaledVector(ray,Math.min(distance,sqrt(available+along*along)-along))
}

function carry(profile,h,rest){
  const {bones:b,orientation,arm,grips}=profile
  const {run,fire,fall,swing,load,breath,recoil,brace,hit,settle}=h
  const chest=bearing(b.BoneSpine02)
  // The shoulder bar turns into the firing line before the support arm
  // reaches forward. Do not shift a grip or scale either sleeve to fit.
  for(const s of sides){
    const name='BoneShoulder'+s
    b[name].quaternion.copy(rot(0,s==='L'?-.22*fire:.074*fire)).multiply(rest[name].q)
  }
  // Carry the receiver against the lower chest, with the foregrip higher
  // than the trigger. Lead into the firing line with the torso. At ignition
  // the muzzle faces +Z, with a short rise and a delayed recovery per pulse.
  const gun=fire?rot(.023-.084*recoil+.019*brace,.009*brace,-.048-.023*recoil):
    chest.clone().multiply(rot(-.186-.025*run-.032*swing+.013*breath+.216*fall-.06*hit,
      PI/2-.107-.05*run-.031*swing+.14*fall,-.048-.046*swing+.142*fall-.048*settle))
  const desired=fire?v(-.53,.342+.017*recoil,-.205-.05*recoil+.009*brace).add(b.Root.position):
    v(-.666-.021*swing-.033*fall,-.021+.029*run+.011*breath+.017*load-.078*fall-.02*hit,
      .771-.032*run-.142*fall-.023*hit).applyQuaternion(chest).add(world(b.BoneSpine02))
  const delta=grips.L.clone().sub(grips.R).applyQuaternion(gun)
  const trigger=placeReceiver(desired,world(b.BoneArmR),world(b.BoneArmL),
    delta,arm.upper+arm.forearm-.002)
  for(const s of sides){
    const k=s==='L'?1:-1
    const goal=k===1?trigger.clone().add(delta):trigger
    const pole=fire?(s==='L'?v(.62,-1,.136):v(-.95,-.48,-.51)):
      v(k*.82,-.33-.06*run-.12*fall,-.48+.09*swing*k-.07*fall).applyQuaternion(chest)
    limb(b['BoneArm'+s],b['BoneForeArm'+s],arm.upper,arm.forearm,goal,pole,chest,orientation)
    face(b['BoneHand'+s],gun)
  }
  for(const s of sides){
    const pad=b['Shoulder_'+s],cover=pauldron11(b,s,orientation,true,profile.width)
    // Keep the support-side rail inside the shield's rolled return both
    // when braced and on the running stride leading into a burst.
    if(s==='L'&&(fire||run)){
      const rail=fire?v(-.032,.024,-.014):v(-.032,.016,-.018)
      cover.position.add(rail.applyQuaternion(cover.quaternion))
    }
    pad.position.copy(cover.position)
    pad.quaternion.copy(cover.quaternion)
  }
}

function pose(profile,h,rest){
  const b=profile.bones
  const {run,fire,breath,swing,twist,load,hit,buckle,fall,settle,brace,recoil,t,loss}=h
  b.Root.position.copy(rest.Root.p).add(v(-.024*swing+.027*fall,
    .006*breath-.102*run-.035*load-.109*fire-.013*brace+.022*hit-.244*buckle-.47*fall+.017*settle,
    -.063*fire-.022*brace-.045*hit-.146*buckle-.151*fall))
  b.BoneWaist.quaternion.copy(rot(-.23*fall,.068*twist-.24*fire,.019*swing))
  const pitch=.012*breath+.115*run+.084*fire-.039*brace-.14*hit+.13*buckle*(1-fall)-PI*.5*fall
  const yaw=-(.217+.09*run)*(1-fire)*(1-fall)-.069*twist-1.012*fire+.087*hit
  b.BoneSpine01.quaternion.copy(rot(.26*pitch,.42*yaw))
  face(b.BoneSpine02,rot(pitch,yaw,-.022*swing-.07*hit))
  const relax=loss*ease(t,.745,1.03)
  face(b.BoneHead,rot(.006*breath+.027*run-.017*recoil+.052*hit-1.18*fall-.129*relax,
    .071*breath-.02*swing-.056*fire-.126*relax,-.16*relax))
  step(profile,h)
  carry(profile,h,rest)
  b.Root.updateMatrixWorld(true)
}

function keyTimes(name,duration){
  const frames=Math.ceil(duration*(name==='Idle'?24:60))
  const times=Array.from({length:frames+1},(_,i)=>i*duration/frames)
  if(name==='Basic')for(const t of RIFLE_PULSES)times.push(t,t+.018,t+.054,t+.102)
  if(name==='Fall')times.push(.77,.815,.95,1.03)
  return Array.from(new Set(times.map(t=>+t.toFixed(7)))).sort((a,b)=>a-b)
}

export function fieldMotion(profile){
  const joints=Object.values(profile.bones)
  const rest=Object.fromEntries(joints.map(b=>[b.name,{p:b.position.clone(),q:b.quaternion.clone()}]))
  const moved=['Root','Shoulder_R','Shoulder_L']
  // Keep the same channels across all four clips, including a constant
  // pose when a joint stands still, so the runtime can blend the actions.
  try{
    return Object.entries(lengths).map(([name,duration])=>{
      const times=keyTimes(name,duration)
      const tracks=joints.filter(b=>b.name!=='Muzzle'&&b.name!=='Rifle'&&b.name!=='Root')
        .map(b=>({name:b.name,path:'rotation',values:[]}))
      for(const id of moved)tracks.push({name:id,path:'translation',values:[]})
      for(const t of times){
        pose(profile,movement(name,t),rest)
        for(const track of tracks){
          const node=profile.bones[track.name]
          if(track.path==='translation')track.values.push(node.position.toArray())
          else{
            const q=node.quaternion.clone().normalize(),previous=track.values.at(-1)
            const flip=previous&&q.dot(new Quaternion().fromArray(previous))<0
            track.values.push(flip?q.toArray().map(x=>-x):q.toArray())
          }
        }
      }
      return {name,times,tracks}
    })
  }finally{
    for(const b of joints){
      b.position.copy(rest[b.name].p)
      b.quaternion.copy(rest[b.name].q)
    }
    profile.bones.Root.updateMatrixWorld(true)
  }
}
