// PLACEHOLDER_SC2. Six faults on the seated suit, in the coordinates of
// tools/art/lobby-raynor/seat.mjs. Only the contact points move with the rig.
import * as T from 'three'
import {streaks} from './raynor-streaks.mjs'

const vector=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const {sin,cos}=Math
const smooth=(a,b,t)=>T.MathUtils.smoothstep(t,a,b)
const noise=n=>T.MathUtils.euclideanModulo(sin(n*91.27+3.19)*43758.55,1)

function terminal(seat,joint,x,y,z){
  const bone=seat.getObjectByName('RMR_Ctrl_'+joint+'_SkinPoint')
  const local=bone.worldToLocal(seat.localToWorld(vector(x,y,z)))
  const position=vector()
  return room=>room.worldToLocal(bone.localToWorld(position.copy(local)))
}

function discharge(batch){
  const points=Array.from({length:10},()=>vector())
  return (start,end,normal,power,seed,branch)=>{
    const steps=branch?5:9
    const radius=branch?.021:.035
    for(let i=0;i<=steps;i++){
      const k=i/steps,m=sin(k*Math.PI)*(branch?.58:1)
      const point=points[i].lerpVectors(start,end,k)
      point.addScaledVector(normal,(.23+noise(seed+3*i)*.19)*m)
      point.y+=(noise(seed+3*i+1)-.5)*m*.47
      point.x+=(noise(seed+3*i+2)-.5)*m*(branch?.52:.28)
      if(i){
        batch.quad(points[i-1],point,radius*4,.038,.29,1.1,power)
        batch.quad(points[i-1],point,radius,1.3,2.8,4,power)
      }
    }
    return points[Math.floor(steps*.45)]
  }
}

const gravity=79,deckY=.02,caseY=deckY+4.81
const caseYaw=8*Math.PI/180
function onCase(p){
  // Top of the closed footrest, excluding its bevel and the loose leaning lid.
  const x=p.x+5.72,z=p.z-6.34
  return Math.abs(cos(caseYaw)*x-sin(caseYaw)*z)<3.32&&Math.abs(sin(caseYaw)*x+cos(caseYaw)*z)<4.48
}

export function armorDamage(room,seat){
  const shoulder={
    from:terminal(seat,'ShoulderPad_L',7.54,17.30,1.31),
    to:terminal(seat,'LeftElbow',6.80,17.11,3.49),
    spur:terminal(seat,'ShoulderPad_L',7.15,18.30,1.93),
    normal:vector(.91,-.06,.41).normalize(),
  }
  const shin={
    from:terminal(seat,'RightKnee',-4.38,7.33,6.84),
    to:terminal(seat,'RightKnee',-5.25,8.16,7.14),
    spur:terminal(seat,'RightKnee',-3.89,6.6,6.33),
    normal:vector(.78,.03,.63).normalize(),
  }
  const cuff={
    from:terminal(seat,'LeftElbow',6.09,16.06,5.34),
    to:terminal(seat,'LeftElbow',6.70,16.08,4.59),
    spur:terminal(seat,'LeftElbow',6.48,16.41,4.68),
    normal:vector(.74,.41,.57).normalize(),
  }
  const knee={
    from:terminal(seat,'LeftKnee',6.26,7.53,6.06),
    to:terminal(seat,'LeftKnee',6.59,6.15,5.74),
    spur:terminal(seat,'LeftKnee',6.08,7.82,6.20),
    normal:vector(.77,.15,.62).normalize(),
  }
  const pauldron={
    from:terminal(seat,'ShoulderPad_R',-5.95,17.64,3.79),
    to:terminal(seat,'ShoulderPad_R',-4.68,17.97,4.06),
    spur:terminal(seat,'ShoulderPad_R',-5.48,17.03,3.9),
    normal:vector(-.47,.17,.87).normalize(),
  }
  const breastplate={
    from:terminal(seat,'Chest',-.76,17.35,5.48),
    to:terminal(seat,'Chest',-.87,16.32,5.37),
    spur:terminal(seat,'Chest',-1.85,17.10,4.96),
    normal:vector(-.32,-.24,.92).normalize(),
  }
  const sites=[shoulder,shin,pauldron,knee,breastplate,cuff]
  const batch=streaks(room),arc=discharge(batch)
  const lamp=new T.PointLight(0x68caff,0,4.6,1.75)
  room.add(lamp)
  const sparks=Array.from({length:12},()=>({p:vector(),velocity:vector(),life:0}))
  const start=vector(),end=vector(),normal=vector(),tail=vector(),local=vector(),fork=vector()
  const inverseSeat=new T.Matrix4()
  let previous=-1,next=0,hit=-10,seed=0,site=shoulder,serial=0

  function eject(t){
    const heavy=site===shoulder||site===pauldron
    const count=heavy?8+Math.floor(noise(seed)*5):4+Math.floor(noise(seed)*4)
    for(let i=0;i<count;i++){
      const s=seed+17*i
      const spark=sparks[i]
      spark.p.copy(start)
      spark.velocity.copy(normal).applyAxisAngle(room.up,(noise(s+2)-.5)*1.64)
        .multiplyScalar((heavy?5:3)+noise(s+3)*(heavy?8:5))
      spark.velocity.y=(heavy?15:10)*noise(s+1)-(heavy?5:3)
      spark.birth=t+noise(s+4)*.095
      spark.life=(heavy?.42:.32)+noise(s+5)*(heavy?.72:.50)
      spark.width=.021+.038*noise(s+6)
      spark.trail=.009+.011*noise(s+7)
      spark.bounces=0
    }
  }

  function fall(t,dt){
    inverseSeat.copy(seat.matrix).invert()
    for(const spark of sparks){
      const {p,velocity}=spark
      const age=t-spark.birth
      if(!spark.life||age<=0||age>=spark.life)continue
      // Integrate in the room, including on the frame of emission. The viewer
      // can turn the seat without dragging already detached fragments along.
      let remaining=Math.min(dt,age)
      while(remaining>0){
        const step=Math.min(remaining,1/90),before=p.y
        remaining-=step
        p.addScaledVector(velocity,step)
        p.y-=.5*gravity*step*step
        velocity.y-=gravity*step
        const crossing=before>=caseY&&p.y<caseY&&onCase(local.copy(p).applyMatrix4(inverseSeat))
        if(crossing||p.y<deckY){
          p.y=(crossing?caseY:deckY)+.01
          velocity.multiplyScalar(.52)
          velocity.y*=-.58
          spark.life=Math.min(spark.life,age+.20)
          if(++spark.bounces>1){spark.life=0;break}
        }
      }
      if(!spark.life)continue
      const hot=1-age/spark.life
      const energy=smooth(0,.38,hot)*(spark.bounces?.46:1)
      const r=spark.width
      tail.copy(p).addScaledVector(velocity,-Math.min(spark.trail,age))
      batch.quad(tail,p,r*2.7,1,.17,.012,energy*.71,.03)
      batch.quad(tail,p,r,5,.45+hot*1.9,.08+hot*.31,energy,.08)
      batch.quad(p,p,r*2.1,3.8,.35+hot*1.68,.13,energy)
    }
  }

  return (t,camera)=>{
    if(previous<0||t<previous||t-previous>.35){
      next=t+.68
      hit=-10
      for(const item of sparks)item.life=0
    }
    const dt=Math.min(.35,Math.max(0,t-previous))
    previous=t
    const strike=t>=next
    if(strike){
      seed=++serial*97
      site=sites[(serial-1)%sites.length]
      hit=t
      next=t+1.4+noise(seed+7)*1.3
    }
    const age=t-hit
    lamp.intensity=0
    batch.begin(camera)
    if(age<.42){
      normal.copy(site.normal).applyQuaternion(seat.quaternion)
      start.copy(site.from(room)).addScaledVector(normal,.046)
      end.copy(site.to(room)).addScaledVector(normal,.035)
      if(strike)eject(t)
      const echo=age-.162
      const repeat=noise(seed+8)>.34&&echo>0
      const power=1-smooth(.041,.135,age)+(repeat?.71*(1-smooth(.021,.123,echo)):0)
      lamp.position.copy(start).addScaledVector(normal,.54)
      const coal=1-smooth(.08,.40,age)
      lamp.color.setRGB(.48*coal*(1-power)+.084*power,.078*coal+.34*power,1.45*power)
      lamp.intensity=power*2.15+coal*.55
      batch.quad(start,start,.21,2.7,.42,.024,coal)
      if(power>.01){
        const pattern=seed+Math.floor(age*32)*31
        fork.copy(arc(start,end,normal,power,pattern,false))
        if(power>.49)arc(fork,site.spur(room),normal,power*.63,pattern+59,true)
        batch.quad(start,start,.54,.25,.78,2.25,power)
        batch.quad(start,start,.17,3.1,3.5,4,power)
        batch.quad(end,end,.23,.24,.73,2.1,power)
      }
    }
    if(age<1.2)fall(t,dt)
    batch.finish()
  }
}
