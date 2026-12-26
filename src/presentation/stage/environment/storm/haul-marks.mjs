import * as T from 'three'
import {texture} from 'three/tsl'
import {snowFeet,snowHeading} from '../terrain/snow-contact.ts'

// Map-locked pressure field, one R8 channel. Low values are silt displacement,
// high values are burnt soil. Never sample hidden actors or extrapolate a route
// over an absence from the player's snapshot.
const cell=4
// The rendered tread edges and the pressure survey follow the same old
// haul route. Its height is sampled on the terrain, never camera-relative.
export const loadingTrack=Object.freeze({x:2720,z:7927,span:600,grade:.079,bend:.00032,gauge:12})
const vehicles=new Set(['worker','ranger','sc2_scv','sc2_siege_tank','sc2_cyclone','sc2_hellion'])
export class HaulMarks {
  last=new Map()
  constructor(region){
    this.region=region
    this.w=region.size.width/cell
    this.h=region.size.height/cell
    this.bytes=new Uint8Array(this.w*this.h)
    const t=new T.DataTexture(this.bytes,this.w,this.h,T.RedFormat)
    t.minFilter=t.magFilter=T.LinearFilter
    this.map=texture(t)
    this.reset()
  }
  stop(){this.last.clear()}
  reset(){
    this.stop()
    this.time=undefined
    this.lastTick=-1
    this.count=0
    this.upload=-Infinity
    this.bytes.fill(0)
    this.dirty=true
    // Mineral aprons are worn even before the first visible worker arrives.
    const {starts,ores}=this.region.layout
    for(const p of starts){
      this.stamp(p.x,p.y,149,r=>Math.max(0,1-Math.abs(r-135)/14)*85)
      for(const ore of ores){
        const x=ore.x-p.x,z=ore.y-p.y,d=Math.hypot(x,z)
        if(d>276)continue
        for(let r=130;r<d;r+=6){
          this.stamp(p.x+x*r/d,p.y+z*r/d,16,l=>79*(1-l/16))
        }
      }
    }
    for(const q of ores)this.stamp(q.x,q.y,42,r=>80*(1-r/42))
    // Old, partly buried haulage marks on the southern loading flat.
    // Interrupt the two wheel paths where rock shows through the silt.
    const route=loadingTrack
    for(let i=0;i<=route.span;i+=2){
      const x=route.x+i,z=route.z-i*route.grade-i*i*route.bend
      const fade=Math.sin(i*.022)*.45+Math.sin(i*.031)*.3+.39
      if(fade<.12)continue
      for(const side of [-1,1]){
        const y=z+side*route.gauge
        if(!this.region.fieldAt(x,y).walk)continue
        const depth=98*Math.min(1,fade)*(.91+.09*Math.sin(i*.76))
        this.stamp(x,y,6,r=>depth*(1-r/6))
      }
    }
    // Eroded blast marks have no raised rim or impassable geometry.
    this.impact(3208,7644,54,.64)
    this.impact(2685,7865,30,.58)
    this.map.value.needsUpdate=true
  }
  stamp(x,z,r,weight){
    const i0=Math.max(0,Math.floor((x-r)/cell)),i1=Math.min(this.w-1,Math.floor((x+r)/cell))
    const j0=Math.max(0,Math.floor((z-r)/cell)),j1=Math.min(this.h-1,Math.floor((z+r)/cell))
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const dx=(i+.5)*cell-x,dz=(j+.5)*cell-z,d=Math.sqrt(dx*dx+dz*dz)
      if(d>r)continue
      const a=weight(d,dx,dz),k=j*this.w+i
      if(a>this.bytes[k]+.5){this.bytes[k]=Math.round(a);this.dirty=true}
    }
  }
  impact(x,z,radius,amount){
    const phase=x*.13+z*.07
    this.stamp(x,z,radius,(d,u,v)=>{
      const a=Math.atan2(v,u)
      const noise=Math.sin(u*1.76+v*.57+phase)*Math.cos(v*.89+phase)
      const reach=radius*(.5+.09*Math.sin(a*7+phase)+.07*Math.cos(a*11)+.17*Math.cos(a*5-phase)**6+.12*noise)
      return 255*amount*(.89+.11*noise)*Math.max(0,1-(d/reach)**1.6)
    })
  }
  accept(frame){
    if(this.lastTick===frame.tick)return
    this.lastTick=frame.tick
    for(const e of frame.fx??[]){
      if(e.type!=='blast'||!Number.isFinite(e.x+e.y))continue
      const s=this.region.fieldAt(e.x,e.y)
      if(s.bed<=s.water)continue
      this.impact(e.x,e.y,48,1)
      this.count++
    }
  }
  update(time,poses){
    if(time===this.time)return
    if(time<this.time)this.reset()
    this.time=time
    const active=new Map()
    for(const e of poses){
      if(!vehicles.has(e.kind)||e.flying||e.burrowed||e.hp<=0)continue
      const from=this.last.get(e.id)
      const d=from?Math.hypot(e.x-from.x,e.y-from.z):Infinity
      if(d<4){active.set(e.id,from);continue}
      active.set(e.id,{x:e.x,z:e.y})
      if(d>40)continue
      const feet=snowFeet(e).filter(f=>f.tread)
      const angle=snowHeading(e),sx=Math.sin(angle),sz=-Math.cos(angle)
      const n=Math.ceil(d/4)
      for(let j=1;j<=n;j++){
        const x=from.x+(e.x-from.x)*j/n,z=from.z+(e.y-from.z)*j/n
        for(const f of feet){
          const radius=f.width*.7
          this.stamp(x+sx*f.x,z+sz*f.x,radius,r=>110*(1-r/radius))
        }
        // Small mining robots scuff a broad strip even without a tread rig.
        if(!feet.length&&e.kind==='sc2_scv')this.stamp(x,z,8,r=>60*(1-r/8))
      }
      if(feet.length||e.kind==='sc2_scv')this.count++
    }
    this.last=active
    if(this.dirty&&time-this.upload>=.2){
      this.map.value.needsUpdate=true
      this.dirty=false
      this.upload=time
    }
  }
  dispose(){this.map.value.dispose();this.stop()}
}
