// Port of the accepted 03.5 air response. Pure scene logic: seconds and world
// coordinates enter explicitly; no renderer, global state or simulation access.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t)}
const travelBasis=t=>.78*t+.22/.9*(1-Math.cos(.9*t))+.13/2.1*(Math.cos(.8)-Math.cos(2.1*t+.8))
export const windMedia=Object.freeze({rain:{gain:.42,drag:7.5,lift:.015},snow:{gain:1.15,drag:1.6,lift:.14},dust:{gain:1.35,drag:1.35,lift:.18},sand:{gain:.7,drag:4,lift:.05}})
export class WindField {
  events=[]
  #travelTime=null
  #travel=0
  #strengthChanged=false
  constructor(settings={}){this.strength=.75;this.direction=-18;this.configure(settings)}
  configure(settings={}){
    const s=settings.windStrength??settings.strength,d=settings.windDirection??settings.direction
    if(Number.isFinite(s)){
      const next=clamp(s,0,3)
      if(this.#travelTime!==null&&Math.abs(next-this.strength)>1e-6)this.#strengthChanged=true
      this.strength=next
    }
    if(Number.isFinite(d))this.direction=d
  }
  reset(){this.events=[];this.#travelTime=null;this.#travel=0;this.#strengthChanged=false}
  add(event){
    const n=(key,fallback)=>Number.isFinite(event[key])?event[key]:fallback
    const item={x:n('x',0),z:n('z',event.y??0),start:n('start',0),radius:clamp(n('radius',240),25,500),strength:clamp(n('strength',4),0,8),life:clamp(n('life',4),.3,8),speed:clamp(n('speed',520),40,900),width:clamp(n('width',40),8,100)}
    this.events.push(item);this.events=this.events.slice(-32);return item
  }
  history(time){return this.events.filter(e=>time>=e.start&&time-e.start<e.life+12)}
  renderEvents(time){return this.history(time).slice(-4)}
  pulse(event,p,height=0){
    const dx=p[0]-event.x,dz=p[1]-event.z,d=Math.hypot(dx,dz)
    if(d>=event.radius)return null
    const arrival=d/event.speed,duration=Math.min(clamp(2*event.width/event.speed,.14,.45),Math.max(0,event.life-arrival))
    if(duration<=0)return null
    const spatial=(1-smooth(.04*event.radius,event.radius,d))/(1+(d/(event.radius*.65))**2),shear=.12*Math.sin(dx*.071+dz*.053),den=Math.max(8,d)
    return {arrival,duration,amplitude:event.strength*spatial*Math.exp(-Math.max(0,height)/140),x:(dx-dz*shear)/den,z:(dz+dx*shear)/den}
  }
  local(time,p,height=0){
    let x=0,z=0
    for(const event of this.history(time)){
      if(time>=event.start+event.life)continue
      const q=this.pulse(event,p,height);if(!q)continue
      const t=time-event.start-q.arrival;if(t<=0||t>=q.duration)continue
      const force=q.amplitude*Math.sin(Math.PI*t/q.duration);x+=q.x*force;z+=q.z*force
    }
    return {x,z}
  }
  particle(time,p,height,born,medium='rain'){
    const out={x:0,y:0,z:0,vx:0,vy:0,vz:0}
    if(born>=time)return out
    const material=windMedia[medium]??windMedia.rain,k=material.drag
    for(const event of this.history(time)){
      const q=this.pulse(event,p,height);if(!q)continue
      const now=time-event.start-q.arrival,lo=Math.max(0,born-event.start-q.arrival),hi=Math.min(now,q.duration)
      if(hi<=lo)continue
      const w=Math.PI/q.duration,scale=70*q.amplitude*material.gain
      const primitive=s=>Math.exp(-k*(now-s))*(k*Math.sin(w*s)-w*Math.cos(w*s))
      const velocity=Math.max(0,scale*k/(k*k+w*w)*(primitive(hi)-primitive(lo)))
      const distance=Math.max(0,scale*(Math.cos(w*lo)-Math.cos(w*hi))/w-velocity/k)
      out.x+=q.x*distance;out.z+=q.z*distance;out.y+=material.lift*distance
      out.vx+=q.x*velocity;out.vz+=q.z*velocity;out.vy+=material.lift*velocity
    }
    return out
  }
  spring(time,p,kind='grass'){
    let x=0,z=0;const soft=kind==='flag',frequency=soft?5.5:8,damping=soft?1.7:2.3
    for(const event of this.history(time)){
      const q=this.pulse(event,p);if(!q)continue
      const t=time-event.start-q.arrival;if(t<=0)continue
      const response=q.amplitude*(soft?.26:.20)*Math.exp(-damping*t)*Math.sin(frequency*t)
      x+=q.x*response;z+=q.z*response
    }
    return {x,z}
  }
  sample(time,p){
    const strength=this.strength,sway=(5*Math.sin(.11*time)+2*Math.sin(.027*time))*strength,a=(this.direction+sway)*Math.PI/180,x=Math.cos(a),z=Math.sin(a)
    const q=p??[0,0],phase=q[0]*x+q[1]*z,baseGust=Math.max(.05,.78+.22*Math.sin(.9*time-phase*.006)+.13*Math.sin(2.1*time+.8-phase*.02))*strength
    const local=p?this.local(time,p):{x:0,z:0},vx=x*baseGust+local.x,vz=z*baseGust+local.z,total=Math.hypot(vx,vz)
    let travel
    if(this.#travelTime===null||time<this.#travelTime){
      this.#travelTime=time
      this.#travel=strength*travelBasis(time)*70
      this.#strengthChanged=false
      travel=this.#travel
    }else if(!this.#strengthChanged){
      this.#travelTime=time
      this.#travel=strength*travelBasis(time)*70
      travel=this.#travel
    }else{
      if(time>this.#travelTime){
        this.#travel+=strength*(travelBasis(time)-travelBasis(this.#travelTime))*70
        this.#travelTime=time
      }
      travel=this.#travel
    }
    return {x:total>.00001?vx/total:x,z:total>.00001?vz/total:z,strength,gust:Math.min(4.5,total),travel,baseGust,localX:local.x,localZ:local.z}
  }
}
