import * as T from 'three'
import {RIFLE_PULSES} from '../../../../../src/presentation/models/marine/flash.mjs'

const V=(...p)=>new T.Vector3(...p)
const down=V(0,-1,0)
const {sin,cos,PI}=Math, tau=PI*2
const {lerp,smoothstep}=T.MathUtils
export const durations={Idle:2.8,Walk:.68,Basic:.85,Fall:1.1}

function boneSpan(bone,start,end){
  const v=end.clone().sub(start)
  bone.scale.y=v.length()/.5
  bone.position.copy(start)
  bone.quaternion.setFromUnitVectors(down,v.normalize())
}

// Gloved fingers and gun share a rigid transform. Solve both elbows to the
// grip and handguard for every baked key, including recoil and collapse.
function hold(n,ready,swing,breath,fall,kick){
  const gun=n.Rifle
  gun.rotation.set(.17*(1-ready)-.045*ready-.062*kick+.39*fall+.029*swing,
    1.175*(1-ready)+.114*ready+.038*swing,-.071+.052*ready-.31*fall,'YXZ')
  gun.position.set(-.246-.032*ready,.195+.317*ready+breath*.012-.04*fall,.457+.153*ready-.056*kick)
  for(const side of [-1,1]){
    const suffix=side<0?'_R':'_L'
    const pad=n['Shoulder'+suffix]
    pad.position.set(side<0?-.505:.491,.684+ready*.018-.017*swing*side,.039+.05*ready*side)
    pad.rotation.set(-.05*ready+.035*swing*side,side*.074,side*(.047+.07*ready))
    const shoulder=pad.position.clone()
    const wrist=(side<0?V(-.095,-.03,-.02):V(.09,-.055,.48))
      .applyQuaternion(gun.quaternion).add(gun.position)
    const elbow=side<0?V(-.561-.048*ready,.268-.044*ready,.122-.008*ready):
      V(.581-.267*ready,.294+.044*ready,.169+.341*ready)
    elbow.y+=.025*swing*side
    boneSpan(n['Upper'+suffix],shoulder,elbow)
    boneSpan(n['Forearm'+suffix],elbow,wrist)
    if(side>0){
      // Shield bracket tracks the outside of the supporting forearm.
      const arm=wrist.clone().sub(elbow)
      const normal=V(arm.z,0,-arm.x).normalize()
      const shield=n.Shield_L
      shield.position.copy(elbow).lerp(wrist,.4).addScaledVector(normal,.202+.047*ready)
      shield.position.y+=.091-.044*ready
      shield.rotation.set(-.094-.327*ready,Math.atan2(normal.x,normal.z)-.108-.138*ready,.118-ready*.22,'YXZ')
    }
  }
}

function step(n,side,phase,walk,ready,fall,buckle){
  const suffix=side<0?'_R':'_L'
  const thigh=n['Thigh'+suffix],shin=n['Shin'+suffix],boot=n['Boot'+suffix]
  const stride=phase+(side<0?0:.5),u=stride%1
  const pass=Math.max(0,-sin(tau*u))
  const dz=walk*.319*cos(tau*u)+side*(.072+.064*ready)*(1-walk)
  const dy=n.Pelvis.position.y-.205-walk*.174*pass*pass
  const dx=side*(.078-.038*walk)-n.Pelvis.position.x
  const d=Math.min(.8349,Math.hypot(dy,dx,dz))
  const knee=Math.acos(T.MathUtils.clamp((d*d-.45*.45-.385*.385)/(2*.45*.385),-1,1))
  const hip=Math.atan2(.385*sin(knee),.45+.385*cos(knee))+Math.atan2(dz,Math.hypot(dy,dx))
  const sweep=Math.atan2(dx,dy)
  thigh.rotation.set(lerp(-hip,-1.45+side*.074,fall),0,sweep+fall*side*.195,'ZXY')
  shin.rotation.x=lerp(knee,.204,fall)
  boot.rotation.set(hip-knee+pass*walk*.35+fall*.22,side*(.13-.07*walk),-sweep,'XZY')
  if(buckle>0)boot.rotation.x+=buckle*.11
}

// Coordinate origin is on the floor, hips carry the whole upper body.
// The boot counter-rotates around the shin to stay flat during stance.
export function pose(n,name,t){
  const walk=Number(name==='Walk'),shot=Number(name==='Basic'),loss=Number(name==='Fall')
  const phase=t/durations[name],a=tau*phase
  const ready=shot
  const breathe=sin(a)*(1-walk)*(1-loss),swing=sin(a)*walk
  const buckle=loss*smoothstep(t,.045,.39),fall=loss*smoothstep(t,.23,.77)
  const hit=fall*(1-smoothstep(t,.78,1.05))*Math.sin((t-.77)*32)
  let kick=0
  if(shot)for(const peak of RIFLE_PULSES)kick+=Math.exp(-(((t-peak-.018)/.027)**2))
  n.Pelvis.position.set(.036*swing+.055*fall,.995-.028*ready-walk*(.062+.027*cos(a*2))-.203*buckle-.396*fall+.026*hit,-.062*ready-.14*buckle)
  n.Pelvis.rotation.set(0,0,walk*.039*sin(a))
  n.Chassis.rotation.set(.013*breathe+.125*walk+.107*ready-.05*kick-1.52*fall+.18*buckle-.065*hit,
    -.09*swing-.078*ready+.34*fall,-.041*swing-.13*fall)
  n.Chassis.position.y=.045+.009*breathe
  n.Helmet.rotation.set(-.044+.073*ready-.05*walk-.027*swing+.41*fall,
    -.168*(1-ready)+.123*ready+.112*swing+.099*breathe-.26*fall,.02*swing-.25*fall)
  for(const side of [-1,1])step(n,side,phase,walk,ready,fall,buckle)
  hold(n,ready,swing,breathe,fall,kick)
}

export function clips({nodes,bones}){
  const result=[]
  for(const [name,duration] of Object.entries(durations)){
    const keys=Math.ceil(duration*(name==='Basic'?60:30))
    const times=Array.from({length:keys+1},(_,i)=>i*duration/keys)
    const tracks=[]
    for(const b of bones)for(const key of ['position','quaternion','scale']){
      const data=times.map(t=>{pose(nodes,name,t);return b[key].toArray()})
      const Type=key==='quaternion'?T.QuaternionKeyframeTrack:T.VectorKeyframeTrack
      tracks.push(new Type(b.name+'.'+key,times,data.flat()))
    }
    result.push(new T.AnimationClip(name,duration,tracks))
  }
  pose(nodes,'Idle',0)
  return result
}
