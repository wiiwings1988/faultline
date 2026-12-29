import * as T from 'three'
import {hallSpawn,walkPath,walkStep,setHallStairs} from './hall-walk.mjs'

const {atan2,cos,hypot,min,max,sin}=Math
const {clamp}=T.MathUtils
const tau=Math.PI*2

// The ring sits just above the inlaid compass. The moving reticle is tied
// to the destination on the floor, so neither drifts when the camera pans.
function marker(stage,radius,colour){
  const root=new T.Group()
  stage.add(root)
  const mat=new T.MeshBasicMaterial({color:colour,transparent:true,depthWrite:false})
  function arc(r,w,start,length){
    const m=new T.Mesh(new T.RingGeometry(r-w,r,64,1,start,length),mat)
    m.rotation.x=-Math.PI/2
    root.add(m)
  }
  arc(radius,.035,0,tau)
  for(let i=0;i<4;i++)arc(radius+.075,.043,i*Math.PI/2-.31,.62)
  return {root,mat}
}

// Local presentation only. Steering does not create a match, change any
// seat reservation, or dispatch commands to the exhibition simulation.
export function createHallPlayer(stage,venue,company,onMove){
  setHallStairs(venue.stairPath)
  const state={...hallSpawn,yaw:Math.PI,speed:0,distance:0}
  const ring=marker(stage,.76,0xffc04f)
  const destination=marker(stage,.45,0x5cdaff)
  ring.root.visible=destination.root.visible=false
  let waypoints=[],horizontal=0,vertical=0,pulse=0,coasting=false
  let active=false,focused=false,awaitingStep=false
  let viewX=1,viewZ=0

  function stop(){
    horizontal=vertical=pulse=state.speed=0
    waypoints=[]
    awaitingStep=false
    coasting=false
    destination.root.visible=false
  }

  function step(dt){
    const manual=horizontal!==0||vertical!==0
    const goal=waypoints[0]
    // Rotate held keyboard vectors into the current ground-plane basis.
    // Ray-picked waypoints are already in world coordinates.
    const dx=manual?horizontal*viewX+vertical*viewZ:goal?goal.x-state.x:coasting?sin(state.yaw):0
    const dz=manual?vertical*viewX-horizontal*viewZ:goal?goal.z-state.z:coasting?cos(state.yaw):0
    const remaining=hypot(dx,dz)
    const {speed:maxSpeed,accel,brake,turnRate}=company.gait
    if(remaining<.002){
      if(goal&&!manual)waypoints.shift()
      state.speed=0
      coasting=false
      return
    }
    // Turn through the shortest arc. Let the feet plant during a reversal.
    const delta=atan2(dx,dz)-state.yaw
    const turn=atan2(sin(delta),cos(delta))
    state.yaw+=clamp(turn,-turnRate*dt,turnRate*dt)
    const braking=!manual&&waypoints.length===1
    const want=braking?min(maxSpeed,Math.sqrt(2*brake*remaining)):maxSpeed
    const speed=coasting?max(0,state.speed-brake*dt):min(want,state.speed+dt*accel)*max(0,cos(turn))
    const length=manual?speed*dt:min(remaining,speed*dt)
    const p=walkStep(state,dx/remaining*length,dz/remaining*length)
    const moved=hypot(p.x-state.x,p.z-state.z)
    state.x=p.x
    state.z=p.z
    state.distance+=moved
    state.speed=moved/dt
    // A held direction, a path bend or a collision is not a new order.
    if(awaitingStep && !coasting && moved>.0001){
      awaitingStep=false
      onMove?.()
    }
    if(moved<.0001)coasting=false
    if(!manual&&goal){
      if(hypot(p.x-goal.x,p.z-goal.z)<.025)waypoints.shift()
      else if(moved<.0001&&length>.002)waypoints=[]
    }
  }

  return {
    state,
    get visible(){return active&&!focused},
    get head(){return (company.playerHeight||2.35)+.22},
    setViewYaw(yaw){viewX=cos(yaw);viewZ=sin(yaw)},
    enable(){active=true},
    place(x,z,yaw){
      if(!Number.isFinite(x)||!Number.isFinite(z))return
      // The line's arrival point can overlap an exhibit or a chair in a
      // different version of the room. Use the nearest reachable point.
      stop()
      const point=walkPath(state,{x,z}).at(-1)
      if(point){state.x=point.x;state.z=point.z}
      if(Number.isFinite(yaw))state.yaw=yaw
      company.setPlayerPose(state)
    },
    focus(value){focused=value;stop()},
    stop,
    steer(x,z){
      if(!active||focused)return
      if(!x&&!z)awaitingStep=false
      else if(!horizontal&&!vertical)awaitingStep=true
      coasting=!x&&!z&&(horizontal!==0||vertical!==0)&&state.speed>0
      horizontal=x
      vertical=z
      if(x||z){waypoints=[];pulse=0}
    },
    walkTo(point){
      if(!active||focused||!point)return
      horizontal=vertical=0
      coasting=false
      waypoints=walkPath(state,point)
      awaitingStep=waypoints.length>0
      const target=waypoints.at(-1)
      if(target){
        destination.root.position.set(target.x,.099,target.z)
        pulse=1
      }
    },
    update(t,dt){
      ring.root.visible=active&&!focused
      if(active&&!focused&&dt>0){
        // Consume the hall's whole frame, including on slower machines.
        // Small steps keep a fast unit's turn and braking distance stable.
        const steps=Math.ceil(dt*60)
        for(let i=0;i<steps;i++)step(dt/steps)
      }
      company.setPlayerPose(state)
      if(!ring.root.visible)return
      ring.root.position.set(state.x,.094,state.z)
      const depth=company.gait.ringDepth??1
      ring.root.scale.z=depth
      ring.root.rotation.y=depth===1?0:state.yaw
      ring.mat.opacity=.85+.12*sin(3.7*t)
      pulse=max(0,pulse-dt*1.48)
      destination.root.visible=pulse>0||waypoints.length>0
      if(destination.root.visible){
        destination.root.scale.setScalar(.75+.53*pulse)
        destination.mat.opacity=max(.55,pulse)
      }
    },
  }
}
