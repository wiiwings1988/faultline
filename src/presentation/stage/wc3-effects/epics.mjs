import {stampedeAt} from '../../../domain/shared.ts'
import {point,polar,hash,sat} from './brush.mjs'
import {projectile,spark} from './flight.mjs'

const tau=2*Math.PI
const lift=(p,h)=>point(p.x,p.y+h,p.z)
const cycle=t=>t-Math.floor(t)

function dustTrail(b,feet,dir,t,index,f,reduced=false) {
  const puffs=reduced?1:4
  for(let j=0;j<puffs;j++) {
    const phase=cycle(3.8*t+j*.23+index*.73)
    const p=feet.clone().addScaledVector(dir,-13-phase*37)
    p.x+=dir.z*(j%2?7:-7)
    p.z-=dir.x*(j%2?7:-7)
    b.floor(p,3+phase*14)
    b.sprite('dust',p,27+phase*22,15+phase*28,phase*48,0xd8b18f,.72*(1-phase)*f,j*.5,true)
    b.glow(p,4,0xffab49,.38*(1-phase)*f)
    if(!reduced && j===0)b.line(p,p.clone().addScaledVector(dir,-21),1.2,0xff9432,.34*f,.05,0)
  }
}

// Use exactly the same circular chords, launch delays and speed as simulation.
// Only an authoritative collision can suppress a particular runner early.
export function stampede(b,models,s,p,t,f) {
  const {radius,start,life,reduced}=s
  const newest=Math.floor(t*2)
  for(let i=Math.max(0,newest-8);i<=newest;i++){
    if(s.struck?.has(i))continue
    const pose=stampedeAt(start.x,start.z,p.x,p.z,radius,t,i)
    if(!pose)continue
    const dir=point(Math.cos(pose.yaw),0,Math.sin(pose.yaw))
    const foot=b.floor(point(pose.x,0,pose.y),1)
    const age=t-i*.5
    const fade=f*sat(.18+age*4)*sat((radius-Math.hypot(foot.x-p.x,foot.z-p.z)+6)/29)
    const size=(.65+.13*hash(i+5))*fade
    const phase=age+i*.13
    const rig=models.render('wcfx_sANst',foot,dir,phase,life,size)
    models.heroParticles?.render('stampedemissile',foot,dir,age,Infinity,size,s.seed*1024+i)
    const crest=lift(foot,19*size)
    const head=crest.clone().addScaledVector(dir,34*size)
    if(!rig) {
      // A travelling silhouette remains while the local rig is loading.
      b.ink.link(crest.clone().addScaledVector(dir,-21*size),head,9*size,0x604732,fade,6*size)
      for(const fore of [-1,1])for(const side of [-1,1]){
        const stride=Math.sin(phase*13+side*1.7+fore*.73)
        const joint=crest.clone().addScaledVector(dir,fore*12*size)
        joint.x+=dir.z*side*6*size
        joint.z-=dir.x*side*6*size
        const toe=b.floor(joint.clone().addScaledVector(dir,stride*9*size),2)
        b.ink.link(joint,toe,3.8*size,0x412816,fade,1.8*size)
      }
      b.shard(head,lift(head.clone().addScaledVector(dir,8*size),10*size),3*size,s.pal,fade)
    }
    if(!reduced)for(const side of [-1,1]){
      const shoulder=crest.clone().addScaledVector(dir,9*size)
      shoulder.x+=dir.z*side*14*size
      shoulder.z-=dir.x*side*14*size
      b.line(shoulder,shoulder.clone().addScaledVector(dir,-42*size),1.1,s.pal[0],.66*fade,.08,0)
    }
    b.glow(head,7*size,s.pal[0],.42*fade)
    dustTrail(b,foot,dir,phase,i,fade,reduced)
  }
}

function stone(b,models,s,vent,p,t,i,f) {
  const seconds=1.25
  const phase=cycle(t/3-.045*i)
  if(phase*3>=seconds+.48)return
  const u=phase*3/seconds
  const n=s.seed+i*11+Math.floor(t/3-.045*i)*13
  const target=b.floor(polar(p,s.radius*(.38+.52*hash(n+7)),i*2.4+hash(n)),5)
  if(u>=1) {
    const fade=sat((u-1)*seconds/.48)
    if(!s.reduced)b.sprite('blast',lift(target,12),45,46,fade*60,0xffd4a1,f*(1-fade))
    spark(b,lift(target,6),s.pal,fade,14,n,s.reduced?2:5)
    return
  }
  const path=v=>{
    const q=vent.clone().lerp(target,v)
    q.y+=4*v*(1-v)*(65+58*hash(n+8))
    return q
  }
  const tip=path(u), dir=tip.clone().sub(path(u-.01)).normalize()
  models.heroParticles?.render('volcanomissile',tip,dir,u*seconds,Infinity,.72+hash(n)*.43,n)
  if(!models.render('wcfx_sANvm',tip,dir,u*seconds,seconds,.72+hash(n)*.43))
    b.shard(path(u-.055),tip,6,s.pal,f)
  const trail=path(Math.max(0,u-.11))
  b.line(tip,trail,3.7,0xff6b16,.94*f,.13,0)
  b.line(tip,trail,1.4,0xffe588,.94*f,.12,0)
  b.glow(tip,12,0xfb390d,.65*f)
  if(!s.reduced)b.sprite('flame',trail,21,25,t*13+i,0xff722b,.73*f)
}

export function volcano(b,models,s,p,t,f) {
  const grow=sat(t*3.2+.2)
  const scale=.79*grow*f
  const rig=models.render('wcfx_sANvc',p,null,t,s.life,scale)
  const peak=lift(p,66*scale)
  const pulse=.51+.49*Math.cos(tau*t/3)
  const seams=s.reduced?4:8, segs=s.reduced?4:7, rocks=s.reduced?2:5
  // Follow the craggy apron of the local mesh with narrow incandescent seams.
  for(let i=0;i<seams;i++){
    const angle=i*tau/seams+hash(i+13)*.43
    let last=polar(peak,7*scale,angle)
    for(let j=1;j<=segs;j++){
      const u=j/segs
      const a=angle+Math.sin(u*12+i)*.115
      const q=polar(p,(9+83*u)*scale,a)
      const ground=b.height(q.x,q.z)
      q.y=ground+2+66*scale*(1-u)*(1-u*.33)
      if(!rig)b.ink.link(last,q,scale*(7+20*u),i%2?0x412824:0x241919,.95*f,scale*(11+29*u))
      const heat=(.46+.35*Math.sin(t*3-u*4+i)+.16*pulse)*(1-u*.74)
      b.line(last,q,2.4*scale,0xff3509,heat*f,1.5*scale)
      b.line(last,q,.65*scale,0xffbe39,heat*f,.35*scale)
      last=q
    }
    const phase=cycle(t*.78+i*.27)
    if(!s.reduced) {
      const smoke=polar(peak,phase*32,angle,phase*74+4)
      b.sprite('dust',smoke,34+phase*38,44+phase*43,phase*60,0x6b4d47,(1-phase)*.68*f,angle,true)
    }
    const flame=polar(peak,8,angle,9+10*pulse)
    b.sprite('flame',flame,25,24+36*pulse,t*10+i,0xff7d28,f*.8,Math.sin(i+t)*.35)
    if(i<rocks)stone(b,models,s,peak,p,t,i,f)
  }
  b.glow(peak,24,0xff560d,(.53+.31*pulse)*f)
  if(!s.reduced)b.pulse(peak,0xff5012,(5+9*pulse)*f,117)
}

// Historical explicit cast events still carry a point. Keep their trajectories
// distinct from the neutral Tinker's ground rain. Normal attacks use shot FX.
export function airOrdnance(b,models,s,p,t) {
  const rocket=s.id==='Aroc'
  const from=s.start
  const to=lift(p,rocket?14:5)
  if(rocket && Math.hypot(from.x-p.x,from.z-p.z)<1 && !s.target) {
    b.sprite('flash',lift(from,8),26,28,0,s.pal[1],sat(1-t/.26))
    b.glow(from,12,s.pal[0],sat(1-t/.3))
    return
  }
  const travel=Math.min(.62,s.life*.65,Math.max(.17,from.distanceTo(to)/337.5))
  projectile(b,models,{...s,travel,key:rocket?'wcfx_uhrtt':'wcfx_uhgyr',arch:rocket?16:3,
    plan:{shape:rocket?'flame':'stone'}},to,t)
}
