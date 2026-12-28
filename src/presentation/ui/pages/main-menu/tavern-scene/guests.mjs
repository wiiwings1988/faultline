// Ambient figures are independent of room membership. The supplied PLACEHOLDER_WC3 / PLACEHOLDER_SC2 files
// already contain the rigs, skins and clips. No runtime dependency on a CASC
// archive, roster, network, match sim or animation retargeting.
import * as T from 'three'
import {prepare,visitor,specs,gaits} from './guest-rig.mjs'
import {tables} from './venue.mjs'
import {seatFrame} from './tables.mjs'
import {group} from './hall.mjs'
import {shadowLayer} from './inn-light.mjs'
import {storedAppearance,defaultAvatar} from '../tavern-avatars.ts'

const {PI,sin,cos,atan2}=Math
const {smoothstep}=T.MathUtils
const sit='Cinematic Sitting One'

// Table indices refer to the shared 02 floor plan, not global seat IDs.
// Leave the vacant tables and the front of the main projection unobstructed.
const chairs=[
  [0,1],[2,1],[3,1],[3,3],[6,2],[7,2],
  [9,1],[10,0],[11,3],[12,1],[13,2]
]
export const occupied=new Map()
for(const [index,seat] of chairs){
  const table=tables[index]
  if(!occupied.has(table))occupied.set(table,new Set())
  occupied.get(table).add(seat)
}

// Floor, existing model, location, gaze target, optional original idle.
const audience=[
  [0,'Zealot',-1.6,-2.22,.05,1.78],
  [0,'Nbrn',1.16,-2.48,-.46,1.4],
  [0,'Marine',6.23,-2.57,6.81,.52],
  [0,'Zealot',9.72,.14,6.53,.34],
  [0,'Npbm',-7.05,3.97,-6.43,6.25],
  [0,'Marauder',-14.71,-3.53,-14.16,-.42],
  [0,'Marine',-16.53,-.11,-14.18,-.16],
  [0,'Marauder',14.29,2.97,14,.07],
  [0,'Nbrn',11.11,7.51,13.73,7.4],
  [0,'Zealot',7.97,-7.47,6.31,-9.88],
  [0,'hfoo',-3.25,-8.41,-5.1,-10.62],
  [0,'Marine',-7.27,-7.92,-4.27,-10.1],
  [0,'Obla',-14.72,-7.19,-15.9,-8.72],
  [0,'Marine',13.24,-7.51,15.58,-8.21],
  [1,'Marauder',-2.12,-4.77,-.98,1.53],
  [1,'hfoo',9.81,-4.78,5.48,.74,'Cinematic Headnod One'],
  [1,'Obla',-3.48,-10.97,-2.67,-7.98],
  [1,'Marine',3.08,-10.71,3.14,-7.99],
  [1,'Zealot',9.04,-11.45,9.1,-9.14],
  [1,'Npbm',-15.62,-6.87,-15.96,-9.38],
  [1,'Nbrn',16.38,-7.19,15.83,-9.52]
]

const spectators=[
  [-1,'Obla',-2.89,4.05,.35,1.33],
  [-1,'Marine',2.91,4.03,-.18,1.15]
]
export const stationaryGuests=[...audience,...spectators]
  .filter(([floor])=>floor<=0)
  .map(([,id,x,z])=>({x,z,r:specs[id].radius}))

// All walks are on flat, clear stretches of the plan. The idle beats at
// the ends leave time to pivot. A phase offset prevents marching in sync.
const lanes=[
  [0,'Marine',[-2.84,5.86],[3.11,5.78],.01,1.59],
  [0,'hfoo',[-10.24,2.96],[-5.16,2.54],.72,2.34],
  [0,'Obla',[10.91,-2.61],[10.85,4.85],.18,2.59],
  [0,'hfoo',[-1.53,-6.24],[7.82,-6.21],.58,1.6],
  [1,'Marine',[-9.33,-5.21],[-5.36,-5.21],.19,1.68],
  [1,'hfoo',[-.61,-5.14],[7.86,-5.22],.6,2.19],
  [1,'Obla',[-.13,-7.01],[-.13,-10.98],.31,2.55]
]
function stroll(actor,lane){
  const [floor,id,a,b,phase,pause]=lane
  const dx=b[0]-a[0], dz=b[1]-a[1]
  const gait=gaits[id]
  const length=Math.hypot(dx,dz),speed=gait.stroll??gait.speed
  const nx=-dz/length,nz=dx/length
  const gap=specs[id].radius+.62
  let sign=0,previous,metres=0,lean=0
  // Leave each walker time to gather speed, plant a foot and turn. The
  // patrol has a gentler start than the player's direct steering.
  const start=Math.min(length/speed,5.4/gait.accel)
  const brake=Math.min(length/speed,5.4/gait.brake)
  const swivel=Math.min(pause*.78,8.4/gait.turnRate)
  const duration=length/speed+(start+brake)/2
  const half=duration+pause
  const yaw=atan2(dx,dz)
  // Integral of a smoothstep acceleration, so travelled metres and gait
  // speed agree on both sides of a stop. The return turns the other way.
  const ease=(u,ramp)=>u**3/(ramp*ramp)*(1-.5*u/ramp)
  const covered=u=>u<start ? ease(u,start) : u>duration-brake ?
    length/speed-ease(duration-u,brake) : u-start/2
  return (t,lifting,guest)=>{
    const clock=t+2*phase*half
    const leg=Math.floor(clock/half)
    const u=clock%half,back=leg%2===1
    const travel=speed*covered(Math.min(u,duration))
    const progress=travel/length
    const f=back?1-progress:progress
    const turn=smoothstep(u,duration+(pause-swivel)*.5,duration+(pause+swivel)*.5)
    const x=a[0]+dx*f,z=a[1]+dz*f
    const heading=yaw+(back?1-turn:turn)*PI
    const dt=previous===undefined?0:Math.min(.09,t-previous)
    previous=t
    const p=actor.anchor.position
    let pace=speed*smoothstep(u,0,start)*(1-smoothstep(u,duration-brake,duration))
    if(!floor&&!lifting&&dt>0&&guest?.walkStep){
      // Only change sides after the player has passed. Ask the same floor
      // query as manual steering, so a sidestep cannot cut through a chair.
      const rx=guest.x-x,rz=guest.z-z,side=rx*nx+rz*nz
      const along=Math.abs(rx*nz-rz*nx)
      const weight=1-smoothstep(along,gap,2.15)
      if(!weight||Math.abs(side)>gap+.15)sign=0
      else if(!sign){
        sign=side>0?-1:1
        const probe=guest.walkStep({x,z},nx*gap*sign,nz*gap*sign)
        if(Math.hypot(probe.x-x,probe.z-z)<gap*.6&&Math.abs(side)<.28)sign*=-1
      }
      const shift=sign*weight*Math.max(0,gap-Math.abs(side))
      const vx=x+nx*shift-p.x,vz=z+nz*shift-p.z
      const cap=Math.min(1,gait.speed*dt/Math.max(.00001,Math.hypot(vx,vz)))
      const target=guest.walkStep(p,vx*cap,vz*cap)
      const mx=target.x-p.x,mz=target.z-p.z,moved=Math.hypot(mx,mz)
      const delta=atan2(mx,mz)-heading
      const turnToward=moved>.001?T.MathUtils.clamp(atan2(sin(delta),cos(delta)),-.85,.85):0
      lean+=(turnToward-lean)*(1-Math.exp(-gait.turnRate*dt))
      p.set(target.x,0,target.z)
      metres+=moved
      pace=moved/dt
    }else{
      p.set(x,0,z)
      metres=leg*length+travel
      lean=0
    }
    actor.anchor.rotation.y=heading+lean
    // A half turn shifts the weight to the other foot. Keep the small
    // pivot steps separate from actual translation through the aisle.
    const pivoting=4*turn*(1-turn)
    const footTravel=(leg+turn)*actor.strideLength*.5
    actor.pose(t,Math.max(pace,.59*pivoting),metres+footTravel)
  }
}

// The actors keep their original skin and patina. Only dye the shipped
// team masks. Each material+paint pair is shared, with one shader per
// source convention, even when the player and spectators differ in colour.
function guestPaint(guestPass){
  const cache=new Map()
  const colors={
    Marine:[0x3265af,0x3c85a3,0x465b99], Marauder:[0x386691,0x655486],
    Zealot:[0x428ab3,0x4f9e9c], high_templar:[0x36a7da], reaver:[0x308ade], Hydralisk:[0x78648e],
    hfoo:[0x436ba4,0x57758b,0x735167], Obla:[0xad4836,0x90583c],
    ogru:[0xc23925],ugho:[0x9457be],earc:[0x388774],zergling:[0x9950b9],
    hrif:[0x3569b9],opeo:[0xc34426],edry:[0x437e72],esen:[0x8355ae],
    Nbrn:[0x82628c], Npbm:[0x8d5033]
  }
  return (root,id,seq,player,observer,authored)=>{
    const sc=['Marine','Zealot','high_templar','reaver','Marauder','Hydralisk','zergling'].includes(id)
    const palette=colors[id]
    const tint=observer||player
      ? id==='Marine'?0x2d63c8:id==='Obla'?0xd34628:palette[0]
      : palette[seq%palette.length]
    root.traverse(part=>{
      const src=part.material
      if(!part.isMesh||!part.visible||!src.isMeshStandardMaterial||!src.map||src.transparent)return
      const key=src.uuid+'/'+tint+'/'+player
      if(cache.has(key)){part.material=cache.get(key);return}
      const mat=part.material=src.clone()
      cache.set(key,mat)
      mat.metalness=Math.min(mat.metalness,.55)
      mat.aoMapIntensity=.75
      if(id==='Hydralisk'){
        mat.metalness=0
        mat.roughness=.63
        if(src.name==='SMX1_HydraliskEye')mat.emissive.setHex(0xffaa31)
      }
      mat.customProgramCacheKey=()=>authored?'guest-campaign':sc?'guest-enamel':'guest-trim'
      mat.onBeforeCompile=shader=>{
        shader.uniforms.guestTint={value:new T.Color(tint)}
        shader.uniforms.guestLight={value:player?1:0}
        shader.fragmentShader='uniform vec3 guestTint; uniform float guestLight;\n'+shader.fragmentShader
        if(sc&&!authored){
          shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
            #include <map_fragment>
            float enamel=smoothstep(.04,.23,1.-diffuseColor.a);
            float value=dot(diffuseColor.rgb,vec3(.25,.64,.11));
            diffuseColor.rgb=mix(diffuseColor.rgb,guestTint*(.14+1.63*value),enamel*.94);
            diffuseColor.a=1.;
          `)
        }else if(!authored){
          // Local cinematic sheets already include their final armour colours.
          shader.fragmentShader=shader.fragmentShader.replace('#include <metalnessmap_fragment>',`
            #include <metalnessmap_fragment>
            #ifdef USE_METALNESSMAP
              float trim=texture2D(metalnessMap,vMetalnessMapUv).a;
              float value=dot(diffuseColor.rgb,vec3(.32,.52,.16));
              diffuseColor.rgb=mix(diffuseColor.rgb,guestTint*(.176+1.75*value),trim);
            #endif
          `)
        }
        shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
          float rim=pow(1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.),2.);
          outgoingLight+=diffuseColor.rgb*(.055+.115*guestLight);
          outgoingLight+=mix(vec3(.018,.022,.032),vec3(.13,.076,.036),guestLight)*rim;
          #include <opaque_fragment>
        `)
        guestPass?.(shader)
      }
    })
  }
}

// The two observers remain at the table throughout the camera pullback.
export function createCompany(kit,venue,files,renderer,guestPass) {
  const data=new Map()
  const paint=guestPaint(guestPass)
  const floors=venue.floors.map(parent=>group(parent,0,0,0))
  const observers=group(venue.floors[0],0,0,0)
  const actions=[],mixers=[],avatars=new Map()
  const frustum=new T.Frustum(),matrix=new T.Matrix4(),bubble=new T.Sphere(new T.Vector3(),2.55)
  const onScreen=actor=>{
    bubble.center.setFromMatrixPosition(actor.anchor.matrixWorld)
    bubble.center.y+=1
    return frustum.intersectsSphere(bubble)
  }
  const idle=actor=>{
    const phase=(actions.length*.618034)%1
    let last=-1
    actions.push((t,lifting)=>{
      // Stagger only stationary background poses. Walkers, the two table
      // spectators and the battle itself still move on the camera clock.
      const sample=Math.floor(t*24+phase)
      if(lifting&&(!onScreen(actor)||sample===last))return
      last=sample
      actor.pose(t)
    })
  }
  let seq=0,shadowAt=-1,selected=defaultAvatar.model,tableIndex=null,entered=false
  const free={x:0,z:8.89,yaw:PI,speed:0,distance:0}
  let player,barKeeper
  function spawn(floor,id,clip,moving=false,controlled=false) {
    if(!data.has(id))data.set(id,prepare(id,files.get(id)))
    const actor=visitor(kit,floor===-1?observers:floors[floor],data,id,clip,++seq,moving,controlled)
    paint(actor.anchor,id,seq,controlled,floor===-1,files.get(id).tavernHD)
    actor.anchor.traverse(o=>{if(o.castShadow)o.layers.enable(shadowLayer)})
    mixers.push(actor.mixer)
    return actor
  }
  function watch(floor,id,x,z,tx,tz,clip) {
    if(!files.has(id))return
    const actor=spawn(floor,id,clip)
    actor.anchor.position.set(x,0,z)
    actor.anchor.rotation.y=atan2(tx-x,tz-z)
    if(floor===-1)actions.push(t=>actor.pose(t))
    else idle(actor)
  }
  for(const [floor,id,...point] of spectators)watch(floor,files.has(id)?id:'Zealot',...point)

  function staffBar(){
    // Same counter and pick target as camera.mjs. The extra height keeps
    // the keeper's face clear of the small projected castle on the bar.
    const keeper=spawn(0,'Hydralisk',null)
    const {anchor}=keeper
    barKeeper=anchor
    anchor.position.set(5.82,0,-11.19)
    anchor.scale.setScalar(1.14)
    const welcome=atan2(free.x-anchor.position.x,free.z-anchor.position.z)
    anchor.rotation.y=welcome
    let previous=0
    actions.push((time,lifting)=>{
      if(!anchor.visible)return
      const dx=free.x-anchor.position.x,dz=free.z-anchor.position.z
      const near=lifting||tableIndex!==null ? 0 : 1-smoothstep(Math.hypot(dx,dz),3.5,7)
      // A small turn towards a visitor, without sweeping the tail through
      // the counter. The original idle clips still drive the animated rig.
      const glance=T.MathUtils.clamp(atan2(dx,Math.max(dz,.1)),-.48,.48)
      const dt=Math.min(.09,Math.max(0,time-previous))
      previous=time
      anchor.rotation.y=T.MathUtils.damp(anchor.rotation.y,T.MathUtils.lerp(welcome,glance,near),5,dt)
      keeper.pose(time)
    })
  }

  async function fill(yieldIfBusy) {
    if(files.has('hfoo'))for(const [index,seat] of chairs) {
      const table=tables[index],at=seatFrame(table,seat,true)
      const actor=spawn(table.storey,'hfoo',sit)
      actor.anchor.position.set(table.x+at.x,0,table.z+at.z)
      actor.anchor.rotation.y=at.yaw+PI
      idle(actor)
      await yieldIfBusy()
    }
    for(const place of audience){
      watch(...place)
      await yieldIfBusy()
    }
    staffBar()
    for(const lane of lanes) {
      const [floor,id]=lane
      if(files.has(id))actions.push(stroll(spawn(floor,id,null,true),lane))
      await yieldIfBusy()
    }
    entered=true
    positionAvatar()
  }

  function positionAvatar() {
    if(!entered)return
    const id=files.has(selected)?selected:'Marine'
    if(!avatars.has(id))avatars.set(id,spawn(0,id,null,true,true))
    for(const [name,guest] of avatars)guest.anchor.visible=name===id
    player=avatars.get(id)
    const avatar=player.anchor
    const table=tables[tableIndex]
    floors[table?.storey??0].add(avatar)
    if(table) {
      // Stand beside two chairs without displacing their ambient occupants.
      const count=table.kind==='duel'?2:4
      const distance=table.r+(specs[id].tableGap??.85)
      let angle=table.turn+PI/count
      for(let i=0;i<count;i++){
        const candidate=table.turn+(2*i+1)*PI/count
        const x=table.x+distance*sin(candidate),z=table.z+distance*cos(candidate)
        if(!audience.some(([floor,other,px,pz])=>floor===table.storey&&Math.hypot(x-px,z-pz)<specs[other].radius+specs[id].radius+.2)){
          angle=candidate
          break
        }
      }
      avatar.position.set(table.x+distance*sin(angle),0,table.z+distance*cos(angle))
      avatar.rotation.y=angle+PI
    } else {
      avatar.position.set(free.x,0,free.z)
      avatar.rotation.y=free.yaw
    }
    avatar.fresh=true
    renderer.shadowMap.needsUpdate=true
  }
  return {
    fill,
    showKeeperCloseup(active){
      const visible=!active
      if(!barKeeper||barKeeper.visible===visible)return
      barKeeper.visible=visible
      renderer.shadowMap.needsUpdate=true
    },
    setHall(visible){
      for(const floor of floors)floor.visible=visible
      renderer.shadowMap.needsUpdate=true
    },
    setAvatar(id) {
      selected=storedAppearance(id)?.model??defaultAvatar.model
      positionAvatar()
    },
    get playerHeight(){return player?.markerHeight??specs[selected].height*1.12},
    get playerModel(){return files.has(selected)?selected:'Marine'},
    get gait(){return gaits[this.playerModel]},
    setPlayerPose({x,z,yaw,speed,distance},walkStep){
      free.walkStep=walkStep
      free.x=x
      free.z=z
      free.yaw=yaw
      free.speed=speed
      free.distance=distance
      if(!player||tableIndex!==null)return
      player.anchor.position.set(x,0,z)
      player.anchor.rotation.y=yaw
      player.anchor.fresh=true
    },
    focus(index){tableIndex=index;positionAvatar()},
    update(time,lifting=false,eye){
      if(lifting)frustum.setFromProjectionMatrix(matrix.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse))
      for(const step of actions)step(time,lifting,free)
      player?.pose(time,tableIndex===null?free.speed:0,free.distance)
      if(time-shadowAt>=(lifting?1/10:1/24)) {
        renderer.shadowMap.needsUpdate=true
        shadowAt=time
      }
    },
    dispose(){
      for(const mixer of mixers){mixer.stopAllAction();mixer.uncacheRoot(mixer.getRoot())}
      data.clear()
      avatars.clear()
    }
  }
}
