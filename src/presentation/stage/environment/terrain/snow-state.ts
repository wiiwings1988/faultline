import {D} from '../../../../domain/shared.ts'
import {snowBase,saturate,smooth} from './surface.ts'
import {pressSnow,type SnowPose,type Sole} from './snow-contact.ts'
import {shapeSnow,type SnowSite} from './snow-drift.ts'
import {snowfall} from './snowpack.ts'

// R is snow height in tenths of a world unit. One scale for the CPU, the
// depth and colour passes, the selection rings and snow under the colony.
export const snowHeightScale=25.5
const unitsPerByte=snowHeightScale/255
const trackGap=3.8

type Mark={x:number,z:number,c:number,s:number,width:number,length:number,mass:number,depth:number,fill:number}
type Motion={x:number,z:number,time:number,left:number,side:number,heading?:number}
// A terrain may supply its own resting snow. It is evaluated only on a
// preset change and always precedes the common live contacts and tracks.
export interface SnowBed {
 settle(base:Float32Array,columns:number,rows:number,cell:number,depth:number,angle:number,force:number):void
}
/** Local presentation memory, driven solely by visible snapshots and match
 * seconds. No actor references, frame-clock input, or rule mutation. */
export class SnowField {
 readonly width:number
 readonly height:number
 readonly cell=4
 readonly columns:number
 readonly rows:number
 readonly data:Uint8Array
 readonly base:Float32Array
 readonly marks:Mark[]=[]
 private motion=new Map<number,Motion>()
 private cut:Float32Array
 private bank:Float32Array
 private contact:Float32Array
 private mass=0
 private lastTime:number|null=null
 private lastRaster=-Infinity
 private depth=1
 private windAngle?:number
 private windForce?:number
 private readonly site?:SnowSite|SnowBed
 version=0
 constructor(width:number,height:number,site?:SnowSite|SnowBed){
  this.width=width;this.height=height
  this.site=site
  this.columns=Math.ceil(width/this.cell)+1;this.rows=Math.ceil(height/this.cell)+1
  const count=this.columns*this.rows
  this.data=new Uint8Array(count*4);this.base=new Float32Array(count)
  this.cut=new Float32Array(count);this.bank=new Float32Array(count);this.contact=new Float32Array(count)
  if(!site)for(let j=0;j<this.rows;j++)for(let i=0;i<this.columns;i++)this.base[j*this.columns+i]=snowBase(i*this.cell,j*this.cell)
 }
 configure(depth=1,angle=-18,force=.75){
  const reshape=this.site&&(this.windAngle!==angle||this.windForce!==force)
  if(!reshape&&this.depth===depth)return
  if(this.site){
   if('settle' in this.site)this.site.settle(this.base,this.columns,this.rows,this.cell,depth,angle,force)
   else if(reshape)shapeSnow(this.base,this.columns,this.rows,this.cell,this.site,angle,force)
   this.windAngle=angle
   this.windForce=force
  }
  this.depth=depth
  // A paused change needs new elevations, not new tracks or snowfall.
  this.lastRaster=-Infinity
 }
 reset():void {this.marks.length=0;this.motion.clear();this.mass=0;this.lastTime=null;this.lastRaster=-Infinity;this.data.fill(0);this.version++}
 // Use the same model-local contact strips as pressSnow. The two skins of
 // sc2_scv share a kind, but only the tracked model supplies these strips.
 private traceTreads(p:Motion,feet:readonly Sole[],heading:number,dx:number,dz:number,d:number):void {
  const start=p.heading??heading
  const turn=Math.atan2(Math.sin(heading-start),Math.cos(heading-start))
  // Sample by travel of the outer edge, including a pivot with zero translation.
  let radius=0
  for(const foot of feet)radius=Math.max(radius,Math.hypot(Math.abs(foot.x)+foot.width/2,Math.abs(foot.z)+foot.length/2))
  const travel=d+Math.abs(turn)*radius
  if(travel<1e-6)return
  for(;p.left<=travel;p.left+=trackGap){
   const t=p.left/travel,a=start+t*turn,c=Math.cos(a),s=Math.sin(a)
   const x=p.x+dx*t,z=p.z+dz*t
   for(const foot of feet){
    this.marks.push({x:x+s*foot.x+c*foot.z,z:z-c*foot.x+s*foot.z,c,s,
     width:foot.width/2,length:foot.length/2,mass:this.mass,depth:.82,fill:11.8})
   }
  }
  p.left-=travel
  p.heading=heading
 }
 private trace(entity:SnowPose,time:number):void {
  if(D[entity.kind].building||entity.hp<=0)return
  // An explicit empty contact set means airborne boots. Forget the last
  // ground sample so landing cannot fill the crossing with walking tracks.
  if(entity.soles?.length===0){
   this.motion.delete(entity.id)
   return
  }
  const treads=entity.soles?.[0]?.tread?entity.soles:undefined
  const car=entity.kind==='worker'||entity.kind==='ranger',marine=entity.kind==='marine'
  const gap=car||treads?trackGap:marine?21.5:14.5,p=this.motion.get(entity.id)
  const fresh=()=>this.motion.set(entity.id,{x:entity.x,z:entity.y,time,left:gap*.4,side:(entity.id&1)?-1:1,
   heading:treads?entity.angle:undefined})
  if(!p||time-p.time>1||time<p.time||Boolean(treads)!==(p.heading!==undefined))return void fresh()
  const dx=entity.x-p.x,dz=entity.y-p.z,d=Math.hypot(dx,dz),dt=time-p.time
  if(d>Math.max(8,dt*220)||d>64)return void fresh()
  p.time=time
  if(treads){
   this.traceTreads(p,treads,entity.angle,dx,dz,d)
   p.x=entity.x;p.z=entity.y
   return
  }
  if(d<.1)return
  const c=dx/d,s=dz/d
  for(;p.left<=d;p.left+=gap){
   const x=p.x+c*p.left,z=p.z+s*p.left,side=p.side,offset=entity.kind==='worker'?10.5:entity.kind==='ranger'?11.4:entity.kind==='firebat'?6.5:marine?4.2:7.1
   const add=(b:number)=>this.marks.push({x:x-s*b,z:z+c*b,c,s,width:car?3.6:marine?3.3:4.3,length:car?6.5:marine?5.65:7.1,mass:this.mass,depth:car?.82:.92,fill:car?11.8:9.5})
   if(car){add(offset);add(-offset)}else add(side*offset)
   p.side=-p.side
  }
  p.left-=d;p.x=entity.x;p.z=entity.y
 }
 update(time:number,intensity:number,entities:readonly SnowPose[]):boolean {
  if(!Number.isFinite(time))return false
  if(this.lastTime!==null&&time<this.lastTime)this.reset()
  if(this.lastTime===time&&this.lastRaster===time)return false
  const before=this.lastTime??time
  this.mass+=snowfall(before,time,intensity)
  for(const entity of entities)this.trace(entity,time)
  this.lastTime=time
  for(const [id,p]of this.motion)if(time-p.time>1)this.motion.delete(id)
  while(this.marks.length>3500||this.marks.length&&this.mass-this.marks[0].mass>14.9)this.marks.shift()
  // A moving boot must not leave its live impression a stride behind.
  const cadence=entities.some(e=>e.moving) ? .04 : .095
  if(time-this.lastRaster<cadence)return false
  this.lastRaster=time;this.cut.fill(0);this.bank.fill(0);this.contact.fill(0)
  for(const mark of this.marks){
   const amount=this.mass-mark.mass,fade=smooth(0,1,(mark.fill-amount)/(mark.fill-1.2))
   if(fade<.01)continue
   const reach=Math.ceil(Math.hypot(mark.width,mark.length)*1.6/this.cell),cx=Math.round(mark.x/this.cell),cz=Math.round(mark.z/this.cell)
   for(let j=Math.max(0,cz-reach);j<=Math.min(this.rows-1,cz+reach);j++)for(let i=Math.max(0,cx-reach);i<=Math.min(this.columns-1,cx+reach);i++){
    const dx=i*this.cell-mark.x,dz=j*this.cell-mark.z,u=(dx*mark.c+dz*mark.s)/mark.length,v=(-dx*mark.s+dz*mark.c)/mark.width
    const q=Math.pow(Math.pow(Math.abs(u),3.6)+Math.pow(Math.abs(v),3.6),1/3.6),index=j*this.columns+i
    const cut=smooth(1.11,.47,q)*mark.depth*fade,bank=saturate(1-Math.abs(q-1.06)/.49)*.32*fade
    this.cut[index]=Math.max(this.cut[index],cut);this.bank[index]=Math.max(this.bank[index],bank)
   }
  }
  for(const e of entities)if(e.hp>0)pressSnow(e,this.contact,this.columns,this.rows,this.cell)
  const settled=this.site&&'settle' in this.site
  const scale=settled?1:this.depth
  for(let i=0;i<this.base.length;i++){
   const depression=this.cut[i],berm=this.bank[i]*(1-depression)**2,press=this.contact[i]
   const loose=this.base[i]*scale
   const h=(loose*(1-.94*depression)+berm*Math.min(4,loose*.6))*(1-press)
   // Historical imprints survive a GM change, but a footprint cannot
   // paint white snow back onto a bare steel plate or wind-scoured soil.
   const cover=this.site?smooth(0,1.2,loose):1
   this.data[i*4]=Math.round(Math.max(0,Math.min(255,h/unitsPerByte)))
   this.data[i*4+1]=Math.round(255*press*cover)
   this.data[i*4+2]=Math.round(255*depression*cover)
   this.data[i*4+3]=Math.round(Math.min(255,berm*650)*cover)
  }
  this.version++;return true
 }
 // Include neighbouring vertices so the entire ring clears the interpolated
 // surface even when its edge crosses a berm between two samples.
 selectionHeight(x:number,z:number,radius:number):number {
  const reach=radius+2*this.cell
  const x0=Math.max(0,Math.floor((x-reach)/this.cell)),x1=Math.min(this.columns-1,Math.ceil((x+reach)/this.cell))
  const z0=Math.max(0,Math.floor((z-reach)/this.cell)),z1=Math.min(this.rows-1,Math.ceil((z+reach)/this.cell))
  let top=0
  for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++)top=Math.max(top,this.data[(j*this.columns+i)*4])
  return top*unitsPerByte+.025
 }
 heightAt(x:number,z:number):number {
  const ix=Math.max(0,Math.min(this.columns-1,Math.round(x/this.cell))),iz=Math.max(0,Math.min(this.rows-1,Math.round(z/this.cell)))
  return this.data[(iz*this.columns+ix)*4]*unitsPerByte
 }
 get deposition():number{return this.mass}
}
