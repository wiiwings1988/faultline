// 01N. Keep the 01M motion library intact. Only the altered channels are
// derived, once per shared asset; all pilots sample the same local curves.
import {AnimationClip,AnimationMixer,LoopOnce,Matrix4,Quaternion,QuaternionKeyframeTrack,
  Vector3,VectorKeyframeTrack,MathUtils} from 'three'

const {smoothstep,clamp}=MathUtils
const X=new Vector3(1,0,0),Y=new Vector3(0,1,0),Z=new Vector3(0,0,1)
const pi=Math.PI,tau=pi*2
const pt=o=>new Vector3().setFromMatrixPosition(o.matrixWorld)
const rot=o=>new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(o.matrixWorld))
const turn=(axis,angle)=>new Quaternion().setFromAxisAngle(axis,angle)
const cycle=.56 // two footfalls at nominal movement rate
// Shared bind-space helpers. The offline 01N comparison still uses the
// stepping take below. The field asset selects its own movement take.
export {aim,axis,basis,limb,rot,turn}
export const polishedNames=new Set(['Stand','Stand 01','Walk','Attack','Jump Start','Jump','Jump End'])
function basis(forward,up){
  const f=forward.clone().normalize()
  const r=new Vector3().crossVectors(up,f).normalize()
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(r,new Vector3().crossVectors(f,r),f))
}
function aim(joint,q,weight=1){
  joint.quaternion.slerp(rot(joint.parent).invert().multiply(q),weight)
  joint.updateMatrixWorld(true)
}
function axis(joint,dir,weight=1){
  const q=rot(joint)
  const from=X.clone().applyQuaternion(q)
  const swing=new Quaternion().setFromUnitVectors(from.normalize(),dir.normalize())
  aim(joint,swing.multiply(q),weight)
}
function limb(rig,key){
  const get=n=>rig.getObjectByName('Live_Bone_'+n+'_'+key)
  const port=rig.getObjectByName('Muzzle_'+key)
  const foot=get('Foot')
  const [heel,toe]=foot.userData.sole.map(p=>new Vector3(...p))
  const soleDir=toe.clone().sub(heel)
  return {
    sign:key==='R'?-1:1,
    arm:get('Arm'),fore:get('4arm'),wrist:get('Hand'),
    thigh:get('Leg'),shin:get('Shin'),foot,
    pistol:basis(new Vector3(...port.userData.fxDirection),port.position).invert(),
    boot:basis(soleDir,heel.clone().negate()).invert(),
    pod:rig.getObjectByName('Live_Pod_'+key)
  }
}

function legPose(side,phase,running,plantY,bracing){
  const {sign:s,thigh,shin,foot,boot}=side
  // Center stance on the source hips' two low points. Sweep the support
  // foot backwards, then recover with a raised heel and a forward knee.
  const u=(phase+(s<0?.25:.75))%1
  const travel=(u-.5)*2
  const contact=Math.abs(travel)<=.4
  const phaseAir=((u+.3)%1)/.6
  const swing=contact?0:Math.sin(pi*phaseAir)
  const hip=pt(thigh),knee=pt(shin),ankle=pt(foot)
  const a=knee.distanceTo(hip),b=ankle.distanceTo(knee)
  let reach,drop,pitch
  if(running){
    reach=contact?-.36*travel/.4:-.36*Math.cos(pi*phaseAir)-.10*Math.sin(tau*phaseAir)
    drop=contact?.692-.045*Math.cos(pi*travel/.4):.737-.295*swing
    pitch=contact?.24*smoothstep(travel,.08,.4):
      .24*(1-smoothstep(phaseAir,0,.8))+.76*swing*(1-smoothstep(phaseAir,.24,.84))-.18*swing
    // Preserve a small fraction of the actual source stride.
    reach=.93*reach+.07*(ankle.z-hip.z)
  }else{
    // The pelvis can roll between volleys; keep both soles on one plane
    // instead of carrying the difference in hip height into the ankles.
    reach=(s<0?.14:-.092)-hip.z
    drop=hip.y-plantY
    pitch=0
  }
  const target=new Vector3(s*(running?.15+.05*swing:bracing?.234:.199)-hip.x,-drop,reach)
  const length=clamp(target.length(),Math.abs(a-b)+.002,a+b-.004)
  const direction=target.normalize()
  const pole=new Vector3(s*.16,0,1)
  pole.addScaledVector(direction,-pole.dot(direction)).normalize()
  const along=(a*a+length*length-b*b)/(2*length)
  const thighDir=direction.clone().multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)))
  const shinDir=direction.clone().multiplyScalar(length).sub(thighDir)
  axis(thigh,thighDir)
  axis(shin,shinDir)
  aim(foot,turn(Y,s*(running?.065:.13)).multiply(turn(X,pitch)).multiply(boot))
}

function upperPose(side,name,phase,seconds){
  const {sign:s,arm,fore,wrist,pistol}=side
  const run=name==='Walk',fire=name==='Attack',jump=name.startsWith('Jump')
  const stride=Math.sin(tau*phase)*s
  const breath=Math.sin(tau*phase+.35*s)
  // Both pistols fire within one volley. The weapon event owns damage.
  // A delayed response of the second wrist is purely visual.
  const round=seconds%(1.499/2)
  const lag=round-(s>0?.09:0)
  const kick=fire?smoothstep(lag,0,.052)*(1-smoothstep(lag,.052,.224)):0
  const settle=fire?Math.sin(pi*clamp((lag-.16)/.15,0,1)):0
  const reach=fire?.68-.19*kick:run?.02+.42*stride:jump?-.28:-.12+.05*breath
  const elbow=new Vector3(s*(fire?.24:run?.33:.3),fire?-.75-.08*kick:-.87,reach)
  const lower=new Vector3(s*(fire?-.27:-.01),fire?.19+.18*kick:run?-.32+.31*stride:jump?-.52:-.55,.93)
  axis(arm,elbow,fire?.89:run?.87:jump?.52:.62)
  axis(fore,lower,fire?.92:run?.81:jump?.58:.66)
  const pitch=fire?.018+.145*kick-.026*settle:run?-.30+.155*stride:jump?-.45:-.38+.047*breath
  const heading=fire?-s*.045:s*(run?.062:.115)
  const q=basis(new Vector3(heading,pitch,1),new Vector3(s*.075,1,0)).multiply(pistol)
  aim(wrist,q,fire?.976:run?.88:jump?.66:.75)
}

// Stabilise the held posture but preserve the source's torso turns and accents.
export function optimizedClip(base,source){
  if(!polishedNames.has(source.name))return source
  const rig=base.clone()
  const mixer=new AnimationMixer(rig)
  const action=mixer.clipAction(source).setLoop(LoopOnce,1).play()
  action.clampWhenFinished=true
  const root=rig.getObjectByName('Live_Bone_Root')
  const chest=rig.getObjectByName('Live_Bone_Chest_Top')
  const skull=rig.getObjectByName('Live_Bone_HEAD')
  const legs=[limb(rig,'R'),limb(rig,'L')]
  const walk=source.name==='Walk',idle=source.name.startsWith('Stand')
  const fire=source.name==='Attack',jump=source.name.startsWith('Jump')
  const joints=[root,chest,skull]
  for(const l of legs){
    joints.push(l.arm,l.fore,l.wrist,l.pod)
    if(walk||idle||fire)joints.push(l.thigh,l.shin,l.foot)
  }
  const changes=joints.map(o=>({o,raw:o.quaternion.clone(),values:[],prev:null}))
  const rootRaw=root.position.clone(),positions=[],times=[]
  const duration=walk?cycle:source.duration
  const count=Math.ceil(source.duration*60)
  for(let i=0;i<=count;i++){
    const u=i/count,t=u*source.duration
    // The mixer may skip a write when the source track is held constant.
    for(const j of changes)j.o.quaternion.copy(j.raw)
    root.position.copy(rootRaw)
    action.time=t
    mixer.update(0)
    rootRaw.copy(root.position)
    for(const j of changes)j.raw.copy(j.o.quaternion)
    times.push(duration*u)
    if(!jump){
      root.position.x*=walk?.45:.57
      root.position.z*=walk?.55:.77
    }
    rig.updateMatrixWorld(true)
    const head=rot(skull)
    const q=rot(chest)
    if(walk)q.premultiply(turn(Z,-.038*Math.sin(tau*u))).premultiply(turn(X,-.095))
    if(fire)q.premultiply(turn(X,.065))
    if(jump)q.premultiply(turn(X,.105))
    aim(chest,q)
    aim(skull,head)
    const plantY=Math.max(...legs.map(l=>l.thigh.matrixWorld.elements[13]))-(fire?.707:.75)
    for(const l of legs){
      if(walk||idle||fire)legPose(l,u,walk,plantY,fire)
      upperPose(l,source.name,u,t)
      if(walk||jump){
        const angle=walk?.036*Math.cos(2*tau*u):.108
        l.pod.quaternion.multiply(turn(X,angle))
      }
    }
    for(const j of changes){
      const q=j.o.quaternion
      if(j.prev&&q.dot(j.prev)<0)q.set(-q.x,-q.y,-q.z,-q.w)
      j.values.push(q.x,q.y,q.z,q.w)
      j.prev=q.clone()
    }
    positions.push(...root.position.toArray())
  }
  mixer.stopAllAction();mixer.uncacheRoot(rig)
  const replaced=new Set(changes.map(j=>j.o.name+'.quaternion'))
  replaced.add(root.name+'.position')
  const tracks=source.tracks.filter(track=>!replaced.has(track.name))
    .map(track=>walk?track.clone().scale(duration/source.duration):track)
  for(const j of changes)tracks.push(new QuaternionKeyframeTrack(j.o.name+'.quaternion',times,j.values))
  tracks.push(new VectorKeyframeTrack(root.name+'.position',times,positions))
  return new AnimationClip('Enhanced_'+source.name,duration,tracks)
}
