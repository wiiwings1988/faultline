// 04A | Authored presentation joints. Geometry is in the same +Z-forward
// bind frame as the chest, so hiding a round never moves its launch socket.
import {Bone,Euler,Group,Matrix4,Quaternion,Skeleton,Vector3,MathUtils} from 'three'
import {podJoints} from './rig.mjs'
import {SuitRig} from './weight-02d.mjs'
import {FloatingLids} from './floating-lids.mjs'

const {smoothstep,lerp,clamp,damp}=MathUtils
const v=(p=[0,0,0],sign=1)=>new Vector3(p[0]*sign,p[1],p[2])
const X=new Vector3(1,0,0)
const tmp=v(),axis=v(),pole=v(),elbow=v(),wrist=v(),rot=new Quaternion()
const angles=new Euler(0,0,0,'YXZ')
const soleRotation=new Quaternion()
const swapped={AimArmR:'BoneShoulderR',AimForeArmR:'Mesh02',GloveR:'Mesh02',Guide:'Mesh02',
  AimArmL:'BoneArmL',AimForeArmL:'BoneForeArmL',GloveL:'BoneForeArmL'}

// The original skeleton can be shared by several imported meshes. Only the
// replacement suit receives these indices; leave the donor bind arrays intact.
function extend(source){
  const split=!!source.getBoneByName('tanks')
  const frames=new Map(),joints={}
  const bones=source.bones.slice(),inverses=source.boneInverses.slice()
  for(const name of podJoints){
    const hostName=(split&&swapped[name])||'BoneBack02'
    if(!frames.has(hostName)){
      const host=source.getBoneByName(hostName)
      if(!host)throw Error('04A missing parent '+hostName)
      const frame=new Group()
      frame.name='04A.bind.'+hostName
      frame.matrixAutoUpdate=false
      frame.matrix.copy(source.boneInverses[source.bones.indexOf(host)])
      host.add(frame)
      frames.set(hostName,frame)
    }
    const bone=new Bone()
    bone.name=name
    frames.get(hostName).add(bone)
    joints[name]=bone
    bones.push(bone)
    inverses.push(new Matrix4())
  }
  return {rig:new Skeleton(bones,inverses),joints}
}

function drive(curve,p,channel){
  const k=clamp(p,0,1)*(curve.length-1),i=Math.min(curve.length-2,Math.floor(k))
  return channel===undefined?lerp(curve[i],curve[i+1],k-i)
    :lerp(curve[i][channel],curve[i+1][channel],k-i)
}

// Rigid transform which takes any point on the bind axis to its live pin.
function pin(node,origin,position,q){
  node.quaternion.copy(q)
  node.position.copy(origin).applyQuaternion(q).negate().add(position)
}

function sideRig(sign,id,joints,pod,guide){
  const start=v(pod.stowed,sign),base=v(pod.base,sign),tip=v(pod.tip,sign)
  const pivot=tip.clone().add(start)
  const shoulder=v(guide.shoulder,sign),elbow0=v(guide.elbow,sign),wrist0=v(guide.wrist,sign)
  const upper=elbow0.clone().sub(shoulder),fore=wrist0.clone().sub(elbow0)
  const module=joints['Pod'+id]
  const cells=pod.cells.map((point,i)=>{
    const socket=new Group()
    socket.name='04A.Cell.'+id+i
    socket.position.copy(start).add(v(point,sign))
    module.add(socket)
    return {nose:joints['Nose'+id+i],socket,fired:-Infinity}
  })
  return {sign,module,cells,start,end:v(pod.open,sign),center:v(),base,tip,pivot,
    hinge:v(pod.hinge,sign),lid:joints['Lid'+id],link:joints['Link'+id],rod:joints['Rod'+id],
    mount:v(),axis:pivot.clone().sub(base).normalize(),q:new Quaternion(),
    shoulder,elbow0,wrist0,u:upper.length(),f:fore.length(),upper:upper.normalize(),fore:fore.normalize(),
    arm:joints['AimArm'+id],sleeve:joints['AimForeArm'+id],hand:joints['Glove'+id],last:-Infinity}
}

const freeArm=v(),freeFore=v(),handRotation=new Quaternion()
// The right glove stays on the sight. Swing the left arm with the right
// leg, then blend the wrist around the outside of the returning handle.
function grip(s,guide,up,carry){
  const release=s.sign>0?(carry?.release??0):0
  wrist.copy(s.wrist0).applyQuaternion(guide.quaternion).add(guide.position)
  handRotation.copy(guide.quaternion)
  pole.subVectors(s.elbow0,s.shoulder).addScaledVector(outward.set(s.sign*.126,-.008,.046),up)
  if(release>0){
    const swing=carry.swing
    const upper=-.04+.49*swing,fore=upper+1.32+.22*swing
    freeArm.set(.26-.18*swing,-Math.cos(upper),Math.sin(upper)).setLength(s.u)
    freeFore.set(-.23-.17*swing,-Math.cos(fore),Math.sin(fore)).setLength(s.f)
    wrist.lerp(tmp.copy(s.shoulder).add(freeArm).add(freeFore),release)
    wrist.x+=.047*Math.sin(Math.PI*release)
    pole.lerp(freeArm,release)
    rot.setFromEuler(angles.set(Math.PI/2-fore,-.14-.16*swing,.07))
    handRotation.slerp(rot,release)
  }
  axis.subVectors(wrist,s.shoulder)
  const length=clamp(axis.length(),.001,s.u+s.f-.00001)
  axis.normalize()
  const along=(s.u*s.u-s.f*s.f+length*length)/(2*length)
  pole.addScaledVector(axis,-pole.dot(axis)).normalize()
  elbow.copy(s.shoulder).addScaledVector(axis,along).addScaledVector(pole,Math.sqrt(Math.max(0,s.u*s.u-along*along)))
  rot.setFromUnitVectors(s.upper,tmp.subVectors(elbow,s.shoulder).normalize())
  pin(s.arm,s.shoulder,s.shoulder,rot)
  rot.setFromUnitVectors(s.fore,tmp.subVectors(wrist,elbow).normalize())
  pin(s.sleeve,s.elbow0,elbow,rot)
  pin(s.hand,s.wrist0,wrist,handRotation)
}

const outward=v()
function deploy(s,pod,pitch,spread,cover,time,carry,upgraded){
  const kick=1-smoothstep(time-s.last,0,.16)
  s.q.setFromAxisAngle(X,pitch*pod.pitch)
  const center=s.center.lerpVectors(s.start,s.end,pitch)
  center.x=lerp(s.start.x,s.end.x,spread)
  center.z-=kick*.014
  // The folded suspension absorbs the landing as one assembly. Apply
  // its travel before solving the pistons, door hinge and all four cells.
  if(carry && carry.weight>0){
    const slack=carry.weight*(1-spread)
    center.y+=slack*(carry.dip*.22-s.sign*carry.roll*.070)
    center.z+=slack*s.sign*carry.lag*.15
    s.q.setFromAxisAngle(X,pitch*pod.pitch+slack*carry.dip*.41)
  }
  pin(s.module,s.start,center,s.q)

  // Both pistons have constant cross-sections and lengths. Only the
  // overlap between cylinder and rod changes as the attachment swings.
  s.mount.copy(s.tip).applyQuaternion(s.q).add(center)
  rot.setFromUnitVectors(s.axis,tmp.subVectors(s.mount,s.base).normalize())
  pin(s.link,s.base,s.base,rot)
  pin(s.rod,s.pivot,s.mount,rot)

  // Park the original plate inside the case, including its shadow and
  // overhead bounds. Each wearer has independent bones and shared buffers.
  if(upgraded){
    s.lid.scale.setScalar(.001)
    s.lid.quaternion.copy(s.q)
    s.lid.position.copy(s.start).applyQuaternion(s.q).multiplyScalar(-.001).add(center)
  }else{
    s.lid.scale.setScalar(1)
    const hingeLive=tmp.copy(s.hinge).applyQuaternion(s.q).add(center)
    const hingeRest=axis.copy(s.hinge).add(s.start)
    rot.setFromAxisAngle(X,cover*pod.lid).premultiply(s.q)
    pin(s.lid,hingeRest,hingeLive,rot)
  }
  for(const cell of s.cells){
    const spent=1-smoothstep(time-cell.fired,.66,.90)
    cell.nose.quaternion.copy(s.q)
    cell.nose.position.copy(s.module.position).add(tmp.set(0,-.118*spent,0).applyQuaternion(s.q))
  }
}

export class MissileRack {
  opening=0
  lids=null
  #down=false
  #reverse=0
  #time
  #aim=true
  #carry=null
  constructor(source,{guide,pod,tracks}){
    const {rig,joints}=extend(source)
    this.rig=rig
    this.guide=joints.Guide
    this.helmet=joints.SightHelmet
    this.neck=v(guide.neck)
    this.beam=v(guide.laser)
    this.grip=v(guide.grip)
    this.lift=v(guide.aim).sub(v(guide.grip))
    this.pod=pod
    this.tracks=tracks
    this.sides=[sideRig(-1,'R',joints,pod,guide),sideRig(1,'L',joints,pod,guide)]
  }
  equip(enabled){
    if(!!enabled===!!this.lids)return
    this.lids?.dispose()
    this.lids=enabled?new FloatingLids(this):null
    this.update(this.opening,this.#time??0,this.#aim,this.#carry)
  }
  dispose(){
    this.lids?.dispose()
    this.lids=null
  }
  update(openness,time,aim=true,carry=null){
    this.#aim=aim
    this.#carry=carry
    const p=clamp(openness,0,1),curves=this.tracks
    const dt=clamp(time-(this.#time??time),0,.12)
    this.#time=time
    if(p!==this.opening)this.#down=p<this.opening
    this.opening=p
    // Blend direction at an interrupted raise. The physical extension
    // itself depends only on the observed progress, even on a late spawn.
    this.#reverse=MathUtils.damp(this.#reverse,Number(this.#down),25,dt)
    const pitch=drive(curves.pitch,p)
    const spread=smoothstep(p,0,.80)
    const lid=clamp((p-.27)/.70,0,1)
    const cover=lerp(drive(curves.lidOpen,lid),1-drive(curves.lidClose,1-lid),this.#reverse)
    const t=(time/1.666)%1
    const walk=carry?.weight??0
    // Keep a raised pack ready during a reposition, but carry the optics
    // at the chest until the wearer is able to sight a target again.
    const oneHand=smoothstep(carry?.release??0,.18,1)
    const lift=aim?lerp(drive(curves.raise,p),1-drive(curves.lower,1-p),this.#reverse):0
    const up=lift*(1-.74*walk)*(1-oneHand)
    const move=tmp.copy(this.grip).addScaledVector(this.lift,up)
    move.z+=.083*Math.sin(up*Math.PI)+up*clamp(drive(curves.breathe,t,2),-.007,.007)
    move.y+=up*clamp(drive(curves.breathe,t,1),-.006,.006)
    rot.identity()
    if(walk>0){
      // Stabilise the optics against the right breastplate.
      move.x+=walk*(.29*carry.lag-.14*carry.roll)
      move.y+=walk*(.052+.57*carry.dip)
      move.z+=walk*(.033+.22*carry.dip)
      move.x-=oneHand*.098
      move.y+=oneHand*(.083-.018*carry.swing)
      move.z-=oneHand*(.051+.012*carry.swing)
      rot.setFromEuler(angles.set(walk*(.14+.86*carry.dip)+oneHand*.12,
        -walk*.55*carry.yaw+oneHand*.21,-walk*.72*carry.roll+oneHand*.51))
    }
    pin(this.guide,this.grip,move,rot)
    // Counter the loaded shoulders and look into a turn. At rest the
    // visor and the two eyecups share their authored axis.
    rot.identity()
    if(walk>0)rot.setFromEuler(angles.set(
      -walk*(.074+.52*carry.dip),-walk*(.78*carry.yaw+.84*carry.turn),-walk*.82*carry.roll))
    pin(this.helmet,this.neck,this.neck,rot)
    for(const s of this.sides){
      deploy(s,this.pod,pitch,spread,cover,time,carry,!!this.lids)
      grip(s,this.guide,up,carry)
    }
    this.lids?.update(time)
  }
  launch(side,index,time){
    const s=this.sides[side==='left'?1:0],cell=s.cells[index]
    s.last=time
    cell.fired=time
    this.update(1,time)
    return cell.socket.getWorldPosition(new Vector3())
  }
  laserPoint(point){return this.guide.localToWorld(point.copy(this.beam))}
}

// B2 animates to the ankle. Roll the 04A forefoot about its own hinge
// during push-off. Keep the heel and toe test points shared with soles().
function fitTread(side,boot,weight){
  const {ankle,toe}=side
  const q=soleRotation.copy(ankle.bind).invert().premultiply(ankle.rawQ)
  const heel=ankle.rawP.y+tmp.set(0,-.1165,boot.heel).applyQuaternion(q).y
  const hinge=ankle.rawP.y+tmp.subVectors(toe.rest,ankle.rest).applyQuaternion(q).y
  const front=hinge+tmp.set(0,-.00068,boot.toe).applyQuaternion(q).y
  const slope=Math.asin(clamp(-tmp.set(0,0,1).applyQuaternion(q).y,-1,1))
  const load=smoothstep(heel-front,.02,.12)*(1-smoothstep(front,.008,.054))
  const flex=weight*load*clamp(slope*.76,0,Math.PI/12)
  const rolled=rot.setFromAxisAngle(X,-flex).premultiply(q)
  const tip=hinge+tmp.set(0,-.00068,boot.toe).applyQuaternion(rolled).y
  const low=Math.min(tip,heel)
  side.soleLift=weight*clamp(-low,-.018,.022)*(1-smoothstep(low,.015,.05))
  side.toeFlex=flex
}

export class MissilePose extends SuitRig {
  #time
  #heading
  #turn=0
  #travel=0
  #release=0
  #stepTime
  #height
  #shoulders
  #carry={weight:0,dip:0,lag:0,yaw:0,roll:0,swing:0,turn:0,release:0}
  constructor(rack,scale=32){
    super(rack.rig,scale)
    this.rack=rack
    this.boot={offset:0,heel:-.119,toe:.090,width:.18}
  }
  // Keep short successive move orders on the same footfall. A squad
  // starting together can lead with either foot, at the same clip rate.
  beginWalk(action,id=0){
    const fraction=(id*.61803398875)%1
    action.time=this.#stepTime??action.getClip().duration*((id%2 ? .55 : .05)+fraction*.065)
  }
  #movement(entity,time,walking,action){
    const dt=entity.halted?0:clamp(time-(this.#time??time),0,.12)
    const heading=entity.angle??0
    const turn=heading-(this.#heading??heading)
    this.#time=Math.max(this.#time??time,time)
    if(walking)this.#stepTime=action.time
    if(this.#heading===undefined)this.#heading=heading
    if(!dt)return
    this.#heading=heading
    this.#turn=damp(clamp(this.#turn+Math.atan2(Math.sin(turn),Math.cos(turn)),-.16,.16),0,11,dt)
    this.#travel=clamp(this.#travel+dt*(walking?10:-7),0,1)
    const m=this.#carry
    m.weight=smoothstep(this.#travel,0,1)
    this.#release=clamp(this.#release+dt*(walking?5.6:-7),0,1)
    m.release=smoothstep(this.#release,.04,.94)
    m.turn=this.#turn
    const [r,l]=this.sides
    m.swing=clamp((r.knee.rawP.z-l.knee.rawP.z)*1.55+(r.ankle.rawP.z-l.ankle.rawP.z)*.86,-1,1)

    // Recover the donor's counter-rotation in the suit's bind frame. The
    // same sample drives the hands and the load, including under a slow.
    rot.copy(this.spine.bind).invert().premultiply(this.spine.rawQ)
    angles.setFromQuaternion(rot,'YXZ')
    m.yaw=clamp(angles.y,-.15,.15)+this.#turn
    m.roll=clamp(angles.z,-.075,.075)*.68-.26*this.#turn
    const y=this.root.rawP.y
    this.#height=damp(this.#height??y,y,16,dt)
    this.#shoulders=damp(this.#shoulders??m.yaw,m.yaw,13,dt)
    m.dip=clamp(this.#height-y,-.044,.044)
    m.lag=clamp(m.yaw-this.#shoulders,-.105,.105)
  }
  apply(entity,time,key,action,instant=false){
    if(!action)return
    const p=entity.podOpen??0
    this.capture()
    if(!instant)this.#movement(entity,time,key==='walk',action)
    // A launch samples the exact sight and cell positions without
    // advancing locomotion. A lock takes priority over residual inertia.
    const carry=instant||(entity.podTargetId!=null&&p===1)?null:this.#carry
    const w=carry?.weight??0
    this.rack.update(p,time,true,carry)
    const aim=(1-w)*smoothstep(p,0,.8)
    const breath=drive(this.rack.tracks.breathe,(time/1.666)%1,0)
    // The marine already carries his weight through the running hips.
    // Fade out the stationary knee bias and crouch as the stride takes over.
    const stride=key==='walk'?action.getEffectiveWeight():w
    for(const side of this.sides)fitTread(side,this.boot,stride)
    this.root.node.position.y-=(.018*(1-stride)+.041*aim)/this.root.parent.scale
    this.plant(1-stride)
    for(const {toe,toeFlex} of this.sides){
      if(toeFlex>0){
        const axisLocal=axis.copy(X).applyQuaternion(rot.copy(toe.bind).invert())
        toe.setRotation(rot.setFromAxisAngle(axisLocal,-toeFlex).premultiply(toe.q))
      }
    }
    const pitch=.105-.06*aim+clamp(breath,-.012,.012)*aim
    this.spine.brace(pitch+w*(.056+this.#carry.dip*.58),
      w*this.#carry.yaw,w*this.#carry.roll,.91+.09*Math.max(w,aim))
  }
}
