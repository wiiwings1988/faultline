import * as T from 'three'
import {D, labRoadCoordinates} from '../../../../domain/shared.ts'

// Low-resolution contact field on the road, independent of camera or refresh
// rate. Red and green hold the perturbation of the water normal after a step.
const pitch=2, width=144*pitch, height=448*pitch
export class WaterTrails {
  last=new Map()
  rings=[]
  data=new Uint8Array(width*height*2)
  constructor(){
    this.map=new T.DataTexture(this.data,width,height,T.RGFormat)
    this.map.minFilter=this.map.magFilter=T.LinearFilter
    this.reset()
  }
  reset(){
    this.last.clear()
    this.rings.length=0
    this.data.fill(128)
    this.map.needsUpdate=true
    this.time=-1
  }
  update(time,poses){
    if(time<this.time)this.reset()
    if(time===this.time)return
    const wasActive=this.rings.length>0
    this.time=time
    const recent=new Map()
    for(const e of poses){
      if(e.flying||e.team===2||D[e.kind]?.building||!e.moving)continue
      const {u,v}=labRoadCoordinates(e.x,e.y)
      if(Math.abs(u)>67||Math.abs(v)>222)continue
      const prev=this.last.get(e.id)
      if(prev && Math.hypot(prev.x-u,prev.z-v)<3.5){
        recent.set(e.id,prev)
        continue
      }
      const stamp={x:u,z:v,t:time}
      recent.set(e.id,stamp)
      this.rings.push(stamp)
    }
    this.last=recent
    this.rings=this.rings.filter(r=>time-r.t<.91).slice(-72)
    if(!wasActive&&!this.rings.length)return
    this.data.fill(128)
    for(const r of this.rings){
      const age=(time-r.t)/.91
      const radius=1.75+Math.sqrt(age)*6.3
      const wave=(1-age)**2*99
      const cx=(r.x+72)*pitch,cz=(r.z+224)*pitch,span=(radius+2.5)*pitch
      for(let j=Math.max(0,Math.floor(cz-span));j<Math.min(height,cz+span);j++)
        for(let i=Math.max(0,Math.floor(cx-span));i<Math.min(width,cx+span);i++){
          const x=(i+.5-cx)/pitch,z=(j+.5-cz)/pitch
          const d=Math.sqrt(x*x+z*z),m=d-radius
          if(Math.abs(m)>2.5)continue
          const k=2*(i+j*width),a=wave*Math.sin(3.6*m)*Math.exp(-.75*m*m)/Math.max(.5,d)
          this.data[k]=T.MathUtils.clamp(this.data[k]+a*x,0,255)
          this.data[k+1]=T.MathUtils.clamp(this.data[k+1]+a*z,0,255)
        }
    }
    this.map.needsUpdate=true
  }
  dispose(){this.map.dispose();this.last.clear();this.rings.length=0}
}
