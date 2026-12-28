// One shared hardware budget. Rank visible requests before touching the eight
// permanent lights. Keep event envelopes separate from one-frame emitters.
const rank={flash:7,action:6,hazard:5,combat:4,base:3,motion:2,accent:1}
const free=()=>({x:0,y:0,z:0,color:0,peak:0,intensity:0,radius:0,born:0,life:0,key:null,score:0,group:''})
const limits={
  low:[1,1],medium:[2,2],high:[4,3],ultra:[6,4],cinematic:[8,6],
}
export class LightScheduler {
  // Short bursts outside the eight active slots retain their expiry time.
  // The top eight of each class suffice, independent of army size.
  events=Array.from({length:24},free)
  lists=Object.fromEntries(Object.keys(rank).map(g=>[g,{items:Array.from({length:8},free),count:0}]))
  selected=new Set()
  active=[]
  requested=0
  rejected=0
  visible=0
  order=['flash','action','hazard','combat','base','motion','accent']
  constructor(){this.setTier('high')}
  setTier(tier){
    this.tier=tier
    const [extra,ambient]=limits[tier]??limits.high
    this.extraLimit=extra
    this.ambientLimit=ambient
  }
  setView(bounds){this.bounds=bounds}
  // Do not spend light slots illuminating unseen, distant combat. Account
  // for the oblique camera's vertical projection, especially on ridges.
  inView(x,y,z,radius){
    const b=this.bounds
    if(!b)return true
    const groundZ=z-y*1.187
    return x>=b.x-radius&&x<=b.x+b.w+radius&&groundZ>=b.y-radius*1.56&&groundZ<=b.y+b.h+radius*1.56
  }
  flash(x,y,z,color,peak,radius,time,life){
    if(!(peak>.05&&radius>1)||!Number.isFinite(x+y+z+time))return
    let freeEvent=null,lowest=Infinity
    for(const q of this.events){
      if(!q.peak||q.born+q.life<=time){freeEvent=q;lowest=0;break}
      const remaining=q.peak*(1-Math.min(1,Math.max(0,(time-q.born)/q.life)))**2
      if(remaining<lowest){lowest=remaining;freeEvent=q}
    }
    if(!freeEvent||lowest>peak)return
    const q=freeEvent
    q.x=x;q.y=y;q.z=z;q.color=color;q.peak=peak;q.radius=radius;q.born=time;q.life=Math.max(.05,life)
  }
  offer(x,y,z,color,intensity,radius,group,key){
    if(!(intensity>.01&&radius>1)||!Number.isFinite(x+y+z+radius+intensity+color))return
    this.requested++
    if(!this.inView(x,y,z,radius)){this.rejected++;return}
    const list=this.lists[group]
    if(!list)return
    const a=list.items,b=this.bounds
    const dx=b?(x-b.x)/b.w-.5:0,dz=b?(z-y*1.187-b.y)/b.h-.5:0
    const score=intensity*Math.min(160,radius)*(key!=null&&this.selected.has(key)?1.28:1)/(1+1.7*(dx*dx+dz*dz))
    let n=list.count,at=n
    if(key!=null){
      for(let i=0;i<n;i++)if(a[i].key===key){
        if(a[i].score>=score)return
        at=i;break
      }
    }
    if(at===n){
      if(n===8){if(score<=a[7].score)return;at=7}
      else list.count++
    }
    const s=a[at]
    while(at>0&&a[at-1].score<score){a[at]=a[at-1];at--}
    a[at]=s
    s.x=x;s.y=y;s.z=z;s.color=color;s.radius=radius;s.group=group;s.intensity=intensity;s.score=score;s.key=key
  }
  update(time,lights){
    let idx=0
    for(const q of this.events){
      idx++
      if(!q.peak)continue
      const age=time-q.born
      if(age>=q.life){q.peak=0;continue}
      if(age<0)continue
      const u=age/q.life
      const pulse=Math.min(1,age/.018)*Math.min(1.15,.55*Math.exp(-u*7.5)+.65*(1-u)**2)
      this.offer(q.x,q.y,q.z,q.color,q.peak*pulse*(.94+.06*Math.sin(age*95+idx*2.1)),
        q.radius*(.88+.18*Math.min(1,u*3)),'flash',q)
    }
    this.selected.clear()
    this.active.length=0
    // A dense volley can have dozens of overlapping, already fading flashes.
    // Leave at most three slots for visible continuous attacks and zones.
    // An empty category consumes no reservation. Fill lights get no reserve.
    const hazard=Math.min(1,this.lists.hazard.count)
    const projectiles=Math.min(this.extraLimit-hazard,this.lists.combat.count,2)
    const continuous=Math.min(2,this.lists.action.count)
    const flashLimit=lights.length-Math.min(3,continuous+hazard+projectiles)
    let extra=0,ambient=0
    for(const g of this.order){
      const list=this.lists[g]
      const cap=g==='flash'?flashLimit:g==='action'?lights.length-hazard-Math.min(1,projectiles):lights.length
      const added=rank[g]<=rank.hazard,fill=rank[g]<=rank.base
      for(let i=0;i<list.count;i++){
        const s=list.items[i],key=s.key
        s.key=null
        if(this.active.length>=cap||(added&&extra>=this.extraLimit)||(fill&&ambient>=this.ambientLimit))continue
        if(key!=null&&this.selected.has(key))continue
        if(added)extra++
        if(fill)ambient++
        if(key!=null)this.selected.add(key)
        const light=lights[this.active.length]
        light.color.setHex(s.color)
        light.position.set(s.x,s.y,s.z)
        light.distance=s.radius
        light.intensity=s.intensity
        this.active.push(g)
      }
      list.count=0
    }
    for(let i=this.active.length;i<lights.length;i++){
      const l=lights[i]
      if(l.intensity!==0){l.intensity=0;l.position.set(0,-9000,0);l.distance=.01}
    }
    this.lastRequests=this.requested
    this.culled=this.rejected
    this.requested=this.rejected=0
    this.visible=extra
  }
  stats(){
    return {tier:this.tier,limit:this.extraLimit,ambientLimit:this.ambientLimit,requested:this.lastRequests??0,
      culled:this.culled??0,active:this.active.length,extra:this.visible,groups:[...this.active]}
  }
  reset(){
    for(const q of this.events)q.peak=0
    for(const g of this.order){
      const list=this.lists[g]
      list.count=0
      for(const q of list.items)q.key=null
    }
    this.selected.clear()
    this.active.length=0
    this.requested=this.rejected=this.lastRequests=this.culled=this.visible=0
  }
}
