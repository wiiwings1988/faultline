// All animation curves here are authored for 09. A low cradle between the
// gauntlets replaces the shoulder pocket of 08. No source animation required.
import * as T from 'three'
import {grips,lengths as L,sides} from './rig.mjs'
import {setMantle,setGuard} from './mounts.mjs'
import {RIFLE_PULSES} from '../../../../../src/presentation/models/marine/flash.mjs'
const {sin,cos,PI,exp,sqrt}=Math
const {lerp,smoothstep:smooth}=T.MathUtils
const v=(...a)=>new T.Vector3(...a)
const rot=(x,y=0,z=0)=>new T.Quaternion().setFromEuler(new T.Euler(x,y,z,'YXZ'))
const world=b=>b.getWorldPosition(v())
const q=b=>b.getWorldQuaternion(new T.Quaternion())
const axisX=v(1,0,0)
function face(b,orientation){
  b.quaternion.copy(q(b.parent).invert().multiply(orientation))
}
function frame(y,x){
  const z=v().crossVectors(x,y).normalize()
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(v().crossVectors(y,z),y,z))
}

// Each segment keeps a fixed length. The pole controls which side of the
// joint the hinge takes, and the projected lateral axis carries the armour.
function limb(a,b,goal,pole,lateral,len1,len2){
  const from=world(a),dir=goal.clone().sub(from)
  const d=T.MathUtils.clamp(dir.length(),Math.abs(len1-len2)+.0001,len1+len2-.0001)
  dir.normalize()
  const along=(len1*len1+d*d-len2*len2)/(2*d)
  const bend=sqrt(Math.max(0,len1*len1-along*along))
  const middle=from.clone().addScaledVector(dir,along)
    .addScaledVector(pole.projectOnPlane(dir).normalize(),bend)
  const next=from.clone().addScaledVector(dir,d)
  face(a,frame(from.sub(middle).normalize(),lateral))
  face(b,frame(middle.sub(next).normalize(),lateral))
}

export const durations={Idle:2.8,Walk:.667,Basic:.85,Fall:1.8}
const gauss=(t,c,s)=>exp(-(((t-c)/s)**2))
function state(clip,t){
  const cycle=t/durations[clip],a=2*PI*cycle
  const run=Number(clip==='Walk'),fire=Number(clip==='Basic'),hit=Number(clip==='Fall')
  const breath=clip==='Idle'?sin(a):0
  const shock=hit*gauss(t,.115,.069)*smooth(t,0,.065)
  const buckle=hit*smooth(t,.125,.61),drop=hit*smooth(t,.46,1.092)
  const lift=hit*gauss(t,1.165,.059)
  const rest=hit*smooth(t,1.095,1.52)
  const sway=run*sin(a),load=run*cos(2*a-2.64)
  let kick=0,catchUp=0
  if(fire)for(const p of RIFLE_PULSES){
    kick+=gauss(t,p+.017,.028)*smooth(t,p-.012,p+.009)
    catchUp+=gauss(t,p+.054,.038)
  }
  return {t,a,run,fire,hit,breath,shock,buckle,drop,lift,rest,sway,load,kick,catchUp}
}

// The sole has a 205 mm ground offset before the 09 boot enlargement.
// Ease through toe-off and heel roll instead of sliding a planted foot.
function legs(n,h){
  const {a,run,fire,drop,buckle,t}=h,goals=[]
  const footSlide=smooth(t,.39,1.05)*h.hit
  for(const s of sides){
    const k=s==='R'?-1:1,u=(a/(2*PI)+(s==='L'?.5:0)+.93)%1
    const plant=.407,flight=Math.max(0,(u-plant)/(1-plant))
    const stride=u<plant?.43-.86*u/plant:-.43+.86*smooth(flight,0,1)-.163*sin(2*PI*flight)
    const heel=run*(u<plant?-.17*(1-smooth(u,0,.13))+.53*smooth(u,.27,plant):
      .53+.48*sin(PI*flight)-.70*smooth(flight,.26,1)) - 1.25*footSlide
    const rise=run*.235*sin(PI*flight)**2
    const yaw=k*lerp(.36+.1*fire,.095,run)+k*drop*.24
    const pitch=Math.max(0,sin(heel))*.409-Math.min(0,sin(heel))*.249
    const target=v(k*(.615-.191*run+.112*drop),L.sole*cos(heel)+pitch+rise,
      lerp(k*(.091+.12*fire),stride,run)+.311*footSlide)
    const anchor=n['BoneLeg'+s]
    const hip=world(anchor)
    const available=(L.thigh+L.shin-.002)**2-(target.x-hip.x)**2-(target.z-hip.z)**2
    n.Root.position.y+=Math.min(0,target.y+sqrt(Math.max(.001,available))-hip.y)
    goals.push({s,k,target,yaw,heel,anchor})
  }
  for(const {s,k,target,yaw,heel,anchor} of goals){
    const lateral=axisX.clone().applyQuaternion(rot(0,yaw))
    limb(anchor,n['BoneCalf'+s],target,
      v(k*(.29+.55*buckle-.17*run),.28,1),lateral,L.thigh,L.shin)
    face(n['BoneFoot'+s],rot(heel,yaw))
  }
}

function arms(n,h){
  const {a,breath,sway,load,fire,kick,catchUp,shock,buckle,drop,rest,run}=h
  const chest=n.BoneSpine02
  const roll=rot(-.029+.121*run-.05*kick-.16*shock+.22*drop,
    .36+.28*run+.066*sway-.319*fire+.82*drop,-.012+.04*sway-.105*shock-.14*rest)
  // The rifle origin is the trigger grip. It stays below the chest vents.
  const center=v(-.254+.049*fire-.018*sway,.082+.012*breath+.032*fire+.023*load+.025*kick,
    .547+.052*run-.048*kick+.01*catchUp-.032*shock)
  const fallen=v(-.385,.34,.577).applyQuaternion(q(chest))
  center.lerp(fallen,drop).add(n.Root.position)
  const gun=roll.clone()
  if(drop)gun.slerp(q(chest).multiply(rot(.11,1.36,-.16)),drop)
  const reach=L.upper+L.lower-.003
  const targets={}
  for(const s of sides)targets[s]=world(n['BoneArm'+s]).sub(grips[s].clone().applyQuaternion(gun))
  // Both hands solve against the same receiver. Project the whole receiver
  // into the reachable intersection, never split the supporting glove off it.
  for(let i=0;i<5;i++)for(const s of sides){
    center.sub(targets[s]).clampLength(.16,reach).add(targets[s])
  }
  for(const s of sides){
    const k=s==='R'?-1:1,upper=n['BoneArm'+s],lower=n['BoneForeArm'+s],hand=n['BoneHand'+s]
    const goal=grips[s].clone().applyQuaternion(gun).add(center)
    const lateral=axisX.clone().applyQuaternion(rot(0,-.24))
    const pole=v(k*(1+.04*fire),.15+.08*run,(s==='R'?.38:-.23)-.2*run-.29*drop).applyQuaternion(q(chest))
    limb(upper,lower,goal,pole,lateral,L.upper,L.lower)
    face(hand,gun)
    setMantle(n,s,.013*breath+.022*k*sway-.022*catchUp,sway)
  }
  setGuard(n)
}

export function pose(n,name,t){
  const h=state(name,t)
  const {a,fire,run,breath,kick,catchUp,shock,buckle,drop,lift,rest,load,sway}=h
  n.Root.position.set(-.046*sway+.055*buckle+.062*drop,
    .956+.008*breath-.05*fire-.023*run-.069*load+.039*shock-.242*buckle-.249*drop+.034*lift,
    -.028*fire-.039*catchUp-.073*shock-.137*buckle-.134*drop)
  n.BoneWaist.quaternion.copy(rot(-.14*buckle,-.064+.119*sway+.14*drop,.047*sway-.103*drop))
  n.BoneSpine01.quaternion.copy(rot(.036+.021*run-.06*shock-.51*drop,-.115-.09*fire-.057*sway))
  n.BoneSpine02.quaternion.copy(rot(.036+.013*breath+.071*run-.046*catchUp-.19*shock+.108*buckle-.95*drop+.04*lift,
    -.112-.116*fire-.049*sway+.17*shock,.01+.038*sway-.09*drop))
  n.BoneHead.quaternion.copy(rot(-.035-.055*run-.038*kick+.069*shock+.316*drop-.092*rest,
    .222+.045*sin(a)*Number(name==='Idle')+.182*fire+.034*sway-.28*drop,.053*shock-.184*drop))
  legs(n,h)
  arms(n,h)
  n.Root.updateMatrixWorld(true)
}

// Record all local transforms after the closed kinematic chains are solved.
// Each GLB works in an ordinary glTF viewer without any runtime pose script.
export function animations(actor){
  const clips=[]
  for(const [name,duration] of Object.entries(durations)){
    const count=Math.ceil(duration*(name==='Basic'||name==='Fall'?60:48))
    const times=Array.from({length:count+1},(_,i)=>duration*i/count)
    const channels=actor.bones.map(b=>({b,p:[],r:[]}))
    for(const t of times){
      pose(actor.n,name,t)
      for(const {b,p,r} of channels){
        p.push(...b.position.toArray())
        const next=b.quaternion.toArray()
        if(r.length&&next.reduce((sum,x,i)=>sum+x*r[r.length-4+i],0)<0)for(let i=0;i<4;i++)next[i]*=-1
        r.push(...next)
      }
    }
    const tracks=[]
    for(const {b,p,r} of channels){
      // A stationary foot in a firing stance can still differ from Idle.
      const moving=p.some((x,i)=>Math.abs(x-p[i%3])>1e-7)
      const turning=r.some((x,i)=>Math.abs(x-r[i%4])>1e-7)
      tracks.push(new T.VectorKeyframeTrack(b.name+'.position',moving?times:[0],moving?p:p.slice(0,3)))
      tracks.push(new T.QuaternionKeyframeTrack(b.name+'.quaternion',turning?times:[0],turning?r:r.slice(0,4)))
    }
    clips.push(new T.AnimationClip(name,duration,tracks))
  }
  pose(actor.n,'Idle',0)
  return clips
}
