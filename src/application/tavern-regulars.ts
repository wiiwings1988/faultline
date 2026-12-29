import type {TavernIdentity,TavernPerson} from './tavern.ts'
import {canStand,walkPath,hallSpawn,festival} from './tavern-floor.mjs'

// Same gait and stride family as a human driving the corresponding avatar.
export const hallGaits = {
  opeo:     {speed:1.78,accel:8,brake:11,turnRate:10.5,idle:1.07},
  reaver:   {speed:2.16,accel:10.5,brake:13,turnRate:7.2,idle:.94,ringDepth:1.45},
  marine:   {speed:2.48,accel:12,brake:20,turnRate:9.8,idle:.92},
  hrif:     {speed:2.84,accel:15,brake:17,turnRate:9.5,idle:.88},
  ugho:     {speed:3.22,accel:24,brake:24,turnRate:15,idle:1.18},
  esen:     {speed:3.74,accel:18,brake:22,turnRate:8.6,idle:.91,ringDepth:1.95},
  zergling: {speed:4.52,accel:36,brake:34,turnRate:19,idle:1.26},
}
type Avatar = keyof typeof hallGaits
type Profile = TavernIdentity & {avatar:Avatar; simulated:true}
// The keys (including the suffix within each row) belong to saved friend
// lists. Append new names instead of reordering these slots.
const names:Record<Avatar,string[]> = {
  hrif: ['倒数第三枪','麦芽泡沫','山丘邮差','胡子着火了','一桶黑啤'],
  opeo: ['再砍一棵','阿木下班了','摸鱼的斧头','包里有木头','今天不修塔'],
  ugho: ['夜宵加份骨','墓园看门人','半夜两点半','小骨头','冰箱空了'],
  esen: ['月井捞星星','林间晚风','追月的豹','树上有猫','露水未干'],
  marine: ['只带了半梭','蓝罐头','轨道快递','误按了兴奋剂','机库老周'],
  zergling: ['一口一个矿','飞奔的六六','菌毯滑冰','不等二本','咬完就跑'],
  reaver: ['金灿灿','慢慢挪','甲虫快递员','装弹中','折跃迟到了'],
}
export const regularProfiles:ReadonlyMap<string,Profile> = new Map(
  (Object.keys(names) as Avatar[]).flatMap(avatar=>names[avatar].map((name,index)=>{
    const id='regular-'+avatar+'-'+(index+1)
    return [id,{id,name,avatar,simulated:true}] as const
  }))
)

type Point = {x:number; z:number}
type Walker = {
  person:TavernPerson & Profile
  route:Point[]
  until:number
  speed:number
  pace:number
}
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z)
const toward=(a:Point,b:Point)=>Math.atan2(b.x-a.x,b.z-a.z)
const clamp=(n:number,limit:number)=>Math.max(-limit,Math.min(n,limit))

// One instance per occupied line. Offline uses the same logic. The caller
// provides randomness and time in ms. Never run a match sim for the hall.
export class TavernRegulars {
  private readonly roll:()=>number
  private readonly walkers:Walker[]=[]
  private lastTick?:number
  private initialized=false
  private refillAt=Infinity

  constructor(roll:()=>number) { this.roll=roll }
  get people():TavernPerson[] {return this.walkers.map(w=>w.person)}
  get active() {return this.walkers.length>0 || this.refillAt<Infinity}
  refillDue(now:number) {return now>=this.refillAt}

  // Random floor destinations with a bias towards the central board and
  // the bar. The route solver can stop short. Reject unreachable islands.
  private trip(from:Point, others:Point[], arrival:boolean):Point[] {
    for(let attempt=0;attempt<24;attempt++){
      const near=arrival || this.roll()<.60
      const x=(this.roll()-.5)*(near?20:33)
      const z=arrival ? -4.5+this.roll()*11 : -7.3+this.roll()*17.6
      const goal={x,z}
      if (!canStand(x,z,.16) || others.some(p=>distance(goal,p)<1.85))continue
      const d=distance(from,goal)
      if(d<2.4 || (!arrival && d>15))continue
      const path=walkPath(from,goal)
      const end=path.at(-1)
      if(end && distance(end,goal)<.02)return path
    }
    return []
  }

  reconcile(now:number, humanCount:number, positions:Point[], taken:Set<string>) {
    const limit=Math.max(0,4-humanCount)
    while(this.walkers.length>limit)taken.delete(this.walkers.pop()!.person.id)
    if(this.walkers.length===limit)this.refillAt=Infinity
    else if(!this.initialized)this.refillAt=now
    else if(this.refillAt===Infinity)this.refillAt=now+6000
    this.initialized=true
    if(now<this.refillAt)return
    while(this.walkers.length<limit){
      const available=[...regularProfiles.values()].filter(p=>!taken.has(p.id))
      const fresh=available.filter(p=>!this.walkers.some(w=>w.person.avatar===p.avatar))
      const pool=fresh.length?fresh:available
      if(!pool.length)break
      const identity=pool[Math.floor(this.roll()*pool.length)]
      const point=this.trip(hallSpawn,[...positions,...this.people],true).at(-1)
      if(!point)break
      const person={...identity,x:point.x,z:point.z,yaw:toward(point,festival)}
      this.walkers.push({person,route:[],speed:0,pace:.58+.26*this.roll(),
        until:now+450+this.roll()*1550})
      taken.add(person.id)
    }
    this.refillAt=this.walkers.length===limit?Infinity:now+6000
  }

  step(now:number, visitors:Point[]):TavernPerson[] {
    const dt=Math.min(.18,Math.max(0,now-(this.lastTick??now))/1000)
    this.lastTick=now
    const moved:TavernPerson[]=[]
    if(!dt)return moved
    const bodies=[...visitors,...this.people]
    for(const walker of this.walkers){
      const p=walker.person
      if(now<walker.until)continue
      if(!walker.route.length){
        walker.route=this.trip(p,bodies,false)
        if(!walker.route.length){walker.until=now+650;continue}
      }
      const goal=walker.route[0]
      const gait=hallGaits[p.avatar]
      const distanceLeft=distance(p,goal)
      const delta=toward(p,goal)-p.yaw
      const angle=Math.atan2(Math.sin(delta),Math.cos(delta))
      const yaw=p.yaw+clamp(angle,gait.turnRate*dt)
      p.yaw=Math.atan2(Math.sin(yaw),Math.cos(yaw))
      moved.push(p)
      // Plant both feet on a sharp turn. Follow each segment exactly so a
      // rounded corner cannot send a character through a chair or staircase.
      if(Math.abs(angle)>gait.turnRate*dt+.22){walker.speed=0;continue}
      const stopping=Math.sqrt(2*gait.brake*distanceLeft)
      walker.speed=Math.min(gait.speed*walker.pace,walker.speed+gait.accel*dt,stopping)
      const ratio=Math.min(1,walker.speed*dt/Math.max(.0001,distanceLeft))
      const next={x:p.x+(goal.x-p.x)*ratio,z:p.z+(goal.z-p.z)*ratio}
      if(bodies.some(q=>q!==p && distance(q,next)<1.14 && distance(q,next)<distance(q,p))){
        walker.route=[]
        walker.speed=0
        walker.until=now+300+this.roll()*700
        continue
      }
      p.x=next.x
      p.z=next.z
      if(ratio<1)continue
      walker.route.shift()
      if(!walker.route.length){
        walker.speed=0
        walker.until=now+1100+this.roll()*4100
      }
    }
    return moved
  }
}
