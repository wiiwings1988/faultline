// Floor actors use existing PLACEHOLDER_WC3 / PLACEHOLDER_SC2 rigs.
// The keeper is the only staff member. Named regulars and remote players
// share the same identity, animation, nameplate and picking path.
import * as T from 'three'
import {prepare,visitor,specs,gaits} from './guest-rig.mjs'
import {createHallVisitors,tablePose} from './hall-visitors.mjs'
import {tables} from './venue.mjs'
import {group} from './hall.mjs'
import {shadowLayer} from './inn-light.mjs'
import {storedAppearance,defaultAvatar} from '../tavern-avatars.ts'

const {PI,sin,cos,atan2}=Math
const {smoothstep}=T.MathUtils

// The actors keep their original skin and patina. Only dye the shipped
// team masks. Each material+paint pair is shared, with one shader per
// source convention, even when the players differ in colour.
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
  return (root,id,seq,player,authored)=>{
    const sc=['Marine','Zealot','high_templar','reaver','Marauder','Hydralisk','zergling'].includes(id)
    const palette=colors[id]
    const tint=player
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

export function createCompany(kit,venue,library,renderer,guestPass) {
  const files=library.people
  const data=new Map()
  const paint=guestPaint(guestPass)
  const floors=venue.floors.map(parent=>group(parent,0,0,0))
  const actions=[],mixers=[],avatars=new Map()
  const frustum=new T.Frustum(),matrix=new T.Matrix4(),bubble=new T.Sphere(new T.Vector3(),2.55)
  const onScreen=actor=>{
    bubble.center.setFromMatrixPosition(actor.anchor.matrixWorld)
    bubble.center.y+=1
    return frustum.intersectsSphere(bubble)
  }
  let seq=0,shadowAt=-1,selected=defaultAvatar.model,tableIndex=null,entered=false
  const free={x:0,z:8.89,yaw:PI,speed:0,distance:0}
  let player,barKeeper
  function makeActor(floor,id,clip,moving,controlled,projected=false) {
    if(!data.has(id))data.set(id,prepare(id,files.get(id)))
    const actor=visitor(kit,floors[floor],data,id,clip,++seq,moving,controlled)
    if(!projected){
      paint(actor.anchor,id,seq,controlled,files.get(id).tavernHD)
      actor.anchor.traverse(o=>{if(o.castShadow)o.layers.enable(shadowLayer)})
    }
    return actor
  }
  const visitors=createHallVisitors(library,floors,(id,projected)=>makeActor(0,id,null,true,true,projected))
  let presence={self:undefined,occupied:new Map(),displays:new Map(),count:0}
  let projections=presence.displays
  function spawn(floor,id,clip,moving=false,controlled=false){
    const actor=makeActor(floor,id,clip,moving,controlled)
    mixers.push(actor.mixer)
    return actor
  }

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
    staffBar()
    await yieldIfBusy()
    entered=true
    positionAvatar()
  }

  function ownSeat(){
    const seats=presence.occupied.get(tableIndex)?.seats
    // A missing table permits a local draft. A known table without our
    // account is only a camera inspection, including unconfirmed matches.
    return seats ? seats.findIndex(p=>p.id===presence.self) : null
  }
  function syncProjection(){
    // A visitor may inspect a table whose players are all roaming the hall.
    // Illuminate its map for this camera only and release it on overview.
    const lens=presence.occupied.get(tableIndex)
    projections=lens && !presence.displays.has(tableIndex) ?
      new Map(presence.displays).set(tableIndex,lens) : presence.displays
  }
  function setTavern(state){
    const seat=ownSeat()
    presence=visitors.set(state)
    syncProjection()
    if(ownSeat()!==seat)positionAvatar()
  }

  function positionAvatar() {
    if(!entered)return
    const id=files.has(selected)?selected:'Marine'
    if(!avatars.has(id))avatars.set(id,spawn(0,id,null,true,true))
    for(const [name,guest] of avatars)guest.anchor.visible=name===id
    player=avatars.get(id)
    const avatar=player.anchor
    const table=tables[tableIndex]
    const seat=ownSeat()
    floors[seat===-1 ? 0 : table?.storey??0].add(avatar)
    if(table&&seat!==null&&seat>=0&&seat<8){
      const at=tablePose(tableIndex,seat,id)
      avatar.position.set(at.x,0,at.z)
      avatar.rotation.y=at.yaw
    }else if(table&&seat===null) {
      // Offline preview uses the same first gap as a real table.
      const count=table.kind==='duel'?2:4
      const distance=table.r+(specs[id].tableGap??.85)
      const angle=table.turn+PI/count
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
    fill,setTavern,
    get occupiedTables(){return projections},
    forEachPerson(fn){
      if(presence.self&&player)fn(presence.self,player,specs[this.playerModel].radius,false)
      visitors.forEachPerson(fn)
    },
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
    setPlayerPose({x,z,yaw,speed,distance}){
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
    focus(index){tableIndex=index;syncProjection();positionAvatar()},
    update(time,lifting=false,eye){
      if(eye&&(lifting||presence.count))frustum.setFromProjectionMatrix(matrix.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse))
      for(const step of actions)step(time,lifting,free)
      player?.pose(time,tableIndex===null?free.speed:0,free.distance)
      visitors.update(time,onScreen)
      if(time-shadowAt>=(lifting?1/10:1/24)) {
        renderer.shadowMap.needsUpdate=true
        shadowAt=time
      }
    },
    dispose(){
      visitors.dispose()
      for(const mixer of mixers){mixer.stopAllAction();mixer.uncacheRoot(mixer.getRoot())}
      data.clear()
      avatars.clear()
    }
  }
}
