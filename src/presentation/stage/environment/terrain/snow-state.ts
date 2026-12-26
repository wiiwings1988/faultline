import {D} from '../../../../domain/shared.ts'
import {snowBase,saturate,smooth} from './surface.ts'
import {pressSnow,snowFeet,snowHeading,soleLoad,type SnowDirtyRect,type SnowPose,type Sole} from './snow-contact.ts'
import {shapeSnow,type SnowSite} from './snow-drift.ts'
import {snowfall} from './snowpack.ts'

// R is snow height in tenths of a world unit. One scale for the CPU, the
// depth and colour passes, the selection rings and snow under the colony.
export const snowHeightScale=25.5
const unitsPerByte=snowHeightScale/255
const trackGap=3.8
// A settled footprint has a fixed contour. Only its burial changes with
// precipitation. Keep sparse samples in double precision until the original
// Float32 max blend. Oversized stamps still follow the direct path.
const stencilLimit=262144 // at most 2 MiB per active field, allocated on demand
const scratchLimit=4096

type Mark={x:number,z:number,c:number,s:number,width:number,length:number,mass:number,depth:number,fill:number,
 heel?:number,toe?:number,boot?:boolean}
type Motion={x:number,z:number,time:number,left:number,side:number,heading?:number,kind:SnowPose['kind'],
 stance?:number,travel?:number}
const planted=(foot:Sole)=>foot.width>0&&foot.length>0&&Math.min(foot.heel??0,foot.toe??0)<1.6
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
 readonly cell:number
 readonly columns:number
 readonly rows:number
 readonly data:Uint8Array
 readonly base:Float32Array
 readonly marks:Mark[]=[]
 private motion=new Map<number,Motion>()
 private cut:Float32Array
 private bank:Float32Array
 private contact:Float32Array
 private stencils=new Map<Mark,Float64Array>()
 private stencilWords=0
 private scratch?:Float64Array
 private mass=0
 private lastTime:number|null=null
 private lastRaster=-Infinity
 private stamped=0
 private rasterMass=0
 private previousContacts:number[]=[]
 private mask?: (x:number,z:number)=>boolean
 private depth=1
 private windAngle?:number
 private windForce?:number
 private readonly site?:SnowSite|SnowBed
 private prevContactRect:SnowDirtyRect={x0:1,x1:0,z0:1,z1:0}
 private curContactRect:SnowDirtyRect={x0:1,x1:0,z0:1,z1:0}
 private prevMarksRect:SnowDirtyRect={x0:1,x1:0,z0:1,z1:0}
 lastDirty:SnowDirtyRect={x0:0,x1:0,z0:0,z1:0}
 version=0
 constructor(width:number,height:number,site?:SnowSite|SnowBed,cell=4){
  if(!(Number.isFinite(cell)&&cell>0))throw Error('雪面采样间距无效')
  this.cell=cell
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
 reset():void {
  this.stencils.clear();this.stencilWords=0
  this.marks.length=0;this.motion.clear();this.mass=0;this.lastTime=null;this.lastRaster=-Infinity
  this.previousContacts.length=0;this.stamped=0;this.rasterMass=0
  this.cut.fill(0);this.bank.fill(0);this.contact.fill(0);this.data.fill(0)
  this.prevContactRect.x0=1;this.prevContactRect.x1=0;this.prevContactRect.z0=1;this.prevContactRect.z1=0
  this.prevMarksRect.x0=1;this.prevMarksRect.x1=0;this.prevMarksRect.z0=1;this.prevMarksRect.z1=0
  this.lastDirty.x0=0;this.lastDirty.x1=this.columns-1;this.lastDirty.z0=0;this.lastDirty.z1=this.rows-1
  this.version++
 }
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
    if(!planted(foot))continue
    this.marks.push({x:x+s*foot.x+c*foot.z,z:z-c*foot.x+s*foot.z,c,s,
     width:foot.width/2,length:foot.length/2,mass:this.mass,depth:.82,fill:11.8})
   }
  }
  p.left-=travel
  p.heading=heading
 }
 private trace(entity:SnowPose,time:number):void {
  const feet=snowFeet(entity)
  // Forget the previous contact when a unit leaves the ground. Landing
  // cannot fill an airborne crossing with prints or a pair of vehicle ruts.
  const rig=feet.length===2&&feet[0].gait
  if(D[entity.kind].building||(!rig&&!feet.some(planted))){
   this.motion.delete(entity.id)
   return
  }
  const heading=snowHeading(entity),treads=feet[0].tread
  const marine=entity.kind==='marine'||entity.kind==='sc2_marine'
  const gap=treads?trackGap:marine?21.5:14.5,p=this.motion.get(entity.id)
  const fresh=()=>this.motion.set(entity.id,{x:entity.x,z:entity.y,time,left:gap*.4,side:(entity.id&1)?-1:1,
   kind:entity.kind,heading:treads?heading:undefined})
  if(!p||p.kind!==entity.kind||time-p.time>1||time<p.time||Boolean(treads)!==(p.heading!==undefined))return void fresh()
  const dx=entity.x-p.x,dz=entity.y-p.z,d=Math.hypot(dx,dz),dt=time-p.time
  if(d>Math.max(8,dt*220)||d>64)return void fresh()
  p.time=time
  if(treads){
   // Legacy chassis angles can change with aim alone. Only ground travel
   // stamps their history. Rigged track assemblies also cut pivot arcs.
   const legacy=entity.kind==='worker'||entity.kind==='ranger'
   if(legacy&&d<.1)p.heading=heading
   else this.traceTreads(p,feet,heading,dx,dz,d)
   p.x=entity.x;p.z=entity.y
   return
  }
  if(d<.1)return
  const c=Math.cos(heading),s=Math.sin(heading)
  if(rig){
   // Follow the actual load transfer. A rolling boot may still touch
   // the ground with its toe while its sole projects to almost zero
   // length. Do not stamp the back foot again during that interval.
   const travel=(p.travel??0)+d
   p.travel=travel
   p.x=entity.x;p.z=entity.y
   const standing=(f:Sole)=>planted(f)&&f.length>=.8*f.width&&Math.max(f.heel??0,f.toe??0)<2.4
   const foot=feet.find(f=>Math.sign(f.x)!==p.stance&&standing(f))??
     (travel>gap*2.2?feet.find(standing):undefined)
   if(!foot||travel<gap*.38)return
   const yaw=heading-(foot.yaw??0)
   this.marks.push({x:p.x+s*foot.x+c*foot.z,z:p.z-c*foot.x+s*foot.z,c:Math.cos(yaw),s:Math.sin(yaw),
    width:foot.width*.5,length:foot.length*.5,heel:foot.heel,toe:foot.toe,mass:this.mass,depth:.92,fill:9.5,boot:true})
   p.stance=Math.sign(foot.x)
   p.travel=0
   return
  }
  for(;p.left<=d;p.left+=gap){
   const foot=feet.find(f=>f.x*p.side>=0&&planted(f))??feet.find(planted)!
   // Distance determines the cadence. Use the loaded foot's actual local
   // dimensions, heading and heel-to-toe pitch, including during a strafe.
   const x=p.x+dx*p.left/d,z=p.z+dz*p.left/d,yaw=heading-(foot.yaw??0)
   this.marks.push({x:x+s*foot.x+c*foot.z,z:z-c*foot.x+s*foot.z,c:Math.cos(yaw),s:Math.sin(yaw),
    width:foot.width*.5,length:foot.length*.5,heel:foot.heel,toe:foot.toe,mass:this.mass,depth:.92,fill:9.5,boot:true})
   p.side=foot.x>0?-1:1
  }
  p.left-=d;p.x=entity.x;p.z=entity.y
 }
 // Compare only the numeric inputs to pressSnow, not entity references
 // or the snapshot tick. Reuse the same buffer for idle dry snow tiles.
 private contactsChanged(entities:readonly SnowPose[]):boolean {
  const prev=this.previousContacts
  if(!entities.length&&!prev.length)return false
  let n=0,dirty=false
  const add=(v:number)=>{if(prev[n]!==v)dirty=true;prev[n++]=v}
  for(const e of entities){
   const feet=snowFeet(e)
   if(!feet.length)continue
   add(e.id);add(e.x);add(e.y);add(snowHeading(e));add(feet.length)
   for(const f of feet){
    add(f.x);add(f.z);add(f.width);add(f.length);add(f.cut);add(f.yaw??0);add(f.heel??0);add(f.toe??0)
   }
  }
  if(prev.length!==n)dirty=true
  prev.length=n
  return dirty
 }
 update(time:number,intensity:number,entities:readonly SnowPose[],mask?:(x:number,z:number)=>boolean,allowRaster=true):boolean {
  if(!Number.isFinite(time))return false
  if(this.lastTime!==null&&time<this.lastTime)this.reset()
  const changedMask=mask!==this.mask
  if(changedMask){
   this.stencils.clear();this.stencilWords=0
   this.mask=mask
   this.lastRaster=-Infinity
   this.cut.fill(0);this.bank.fill(0);this.stamped=0
  }
  if(this.lastTime===time&&this.lastRaster===time)return false
  const before=this.lastTime??time
  this.mass+=snowfall(before,time,intensity)
  const first=changedMask?0:this.marks.length
  if(time!==this.lastTime)for(const entity of entities)this.trace(entity,time)
  // A dry footprint outside a permanent patch must not turn up later,
  // when fresh snow covers the ground. Test each sole, not its unit centre.
  if(mask){
   let keep=first
   for(let i=first;i<this.marks.length;i++){
    const m=this.marks[i]
    if(mask(m.x,m.z))this.marks[keep++]=m
   }
   this.marks.length=keep
  }
  this.lastTime=time
  // A tile can omit flying, loaded or hidden actors before they reach us.
  // Keep their old imprints, but never interpolate across the missing pose.
  for(const [id,p]of this.motion)if(p.time!==time)this.motion.delete(id)
  const force=this.lastRaster===-Infinity
  // A moving boot must not leave its live impression a stride behind.
  const cadence=entities.some(e=>e.moving) ? .085 : .11
  if(!force&&(!allowRaster||(time-this.lastRaster<cadence&&(entities.length||!this.previousContacts.length))))return false
  this.lastRaster=time
  let expired=Math.max(0,this.marks.length-3500)
  while(expired<this.marks.length&&this.mass-this.marks[expired].mass>14.9)expired++
  if(expired){
   for(let i=0;i<expired;i++){
    const mark=this.marks[i],stamp=this.stencils.get(mark)
    if(stamp){this.stencilWords-=stamp.length;this.stencils.delete(mark)}
   }
   this.marks.splice(0,expired)
  }
  // Dry history can be extended in place. Marks stay at full depth until
  // 1.2 units of snow have fallen on them, and refill re-rasterization only
  // needs to fire once meaningful deposition accumulates (or on eviction/stop).
  const oldest=this.marks[0]
  const refilling=Boolean(oldest)&&this.mass-oldest.mass>1.2
  const massStep=this.mass-this.rasterMass
  const refillDirty=refilling&&this.stamped>0&&(massStep>=.90||(intensity<=0&&massStep>0))
  const fullTileDirty=Boolean(force||changedMask)
  if(expired||refillDirty){
   if(this.prevMarksRect.x0<=this.prevMarksRect.x1){
    const mx0=this.prevMarksRect.x0,mx1=this.prevMarksRect.x1,mz0=this.prevMarksRect.z0,mz1=this.prevMarksRect.z1
    for(let j=mz0;j<=mz1;j++){
     const rowOff=j*this.columns
     for(let i=mx0;i<=mx1;i++){this.cut[rowOff+i]=0;this.bank[rowOff+i]=0}
    }
   }else{
    this.cut.fill(0);this.bank.fill(0)
   }
   this.stamped=0
  }
  if(!refilling||expired||refillDirty)this.rasterMass=this.mass
  const redrawContacts=this.contactsChanged(entities)||force
  if(!redrawContacts&&!expired&&!refillDirty&&this.stamped===this.marks.length)return false
  let dx0=fullTileDirty?0:this.columns,dx1=fullTileDirty?this.columns-1:-1
  let dz0=fullTileDirty?0:this.rows,dz1=fullTileDirty?this.rows-1:-1
  if((expired||refillDirty)&&this.prevMarksRect.x0<=this.prevMarksRect.x1){
   if(this.prevMarksRect.x0<dx0)dx0=this.prevMarksRect.x0
   if(this.prevMarksRect.x1>dx1)dx1=this.prevMarksRect.x1
   if(this.prevMarksRect.z0<dz0)dz0=this.prevMarksRect.z0
   if(this.prevMarksRect.z1>dz1)dz1=this.prevMarksRect.z1
   this.prevMarksRect.x0=1;this.prevMarksRect.x1=0;this.prevMarksRect.z0=1;this.prevMarksRect.z1=0
  }
  if(fullTileDirty){
   this.contact.fill(0)
  }else if(this.prevContactRect.x0<=this.prevContactRect.x1){
   const px0=this.prevContactRect.x0,px1=this.prevContactRect.x1,pz0=this.prevContactRect.z0,pz1=this.prevContactRect.z1
   if(redrawContacts)for(let j=pz0;j<=pz1;j++){
    const rowOff=j*this.columns
    for(let i=px0;i<=px1;i++)this.contact[rowOff+i]=0
   }
   if(px0<dx0)dx0=px0;if(px1>dx1)dx1=px1;if(pz0<dz0)dz0=pz0;if(pz1>dz1)dz1=pz1
  }
  for(;this.stamped<this.marks.length;this.stamped++){
   const mark=this.marks[this.stamped]
   const amount=this.mass-mark.mass,fade=smooth(0,1,(mark.fill-amount)/(mark.fill-1.2))
   if(fade<.01)continue
   const reach=Math.ceil(Math.hypot(mark.width,mark.length)*1.6/this.cell),cx=Math.round(mark.x/this.cell),cz=Math.round(mark.z/this.cell)
   const j0=Math.max(0,cz-reach),j1=Math.min(this.rows-1,cz+reach)
   const i0=Math.max(0,cx-reach),i1=Math.min(this.columns-1,cx+reach)
   if(i0<dx0)dx0=i0;if(i1>dx1)dx1=i1;if(j0<dz0)dz0=j0;if(j1>dz1)dz1=j1
   if(this.prevMarksRect.x0>this.prevMarksRect.x1){
    this.prevMarksRect.x0=i0;this.prevMarksRect.x1=i1;this.prevMarksRect.z0=j0;this.prevMarksRect.z1=j1
   }else{
    if(i0<this.prevMarksRect.x0)this.prevMarksRect.x0=i0
    if(i1>this.prevMarksRect.x1)this.prevMarksRect.x1=i1
    if(j0<this.prevMarksRect.z0)this.prevMarksRect.z0=j0
    if(j1>this.prevMarksRect.z1)this.prevMarksRect.z1=j1
   }
   const heel=mark.heel??0,toe=mark.toe??0,isBoot=Boolean(mark.boot)
   const df=mark.depth*fade,bf=.32*fade
   const cutArr=this.cut,bankArr=this.bank
   const pitched=heel!==0||toe!==0
   const stamp=this.stencils.get(mark)
   if(stamp){
    for(let k=0;k<stamp.length;){
     const index=stamp[k++],pit=stamp[k++],rim=stamp[k++],load=pitched?stamp[k++]:1
     const cut=pit*df*load,bank=rim*bf*load
     if(cut>cutArr[index])cutArr[index]=cut
     if(bank>bankArr[index])bankArr[index]=bank
    }
    continue
   }
   const cell=this.cell,cols=this.columns,mc=mark.c,ms=mark.s
   const invLen=1/mark.length,invWid=1/mark.width
   const cLen=mc*invLen,sLen=ms*invLen,negSWid=-ms*invWid,cWid=mc*invWid
   const duI=cell*cLen,dvI=cell*negSWid
   const scratch=this.scratch??=new Float64Array(scratchLimit)
   const room=Math.min(scratchLimit,stencilLimit-this.stencilWords)
   let used=0
   for(let j=j0;j<=j1;j++){
    const dz=j*cell-mark.z,dx0m=i0*cell-mark.x
    let u=dx0m*cLen+dz*sLen,v=dx0m*negSWid+dz*cWid
    const rowOff=j*cols
    for(let i=i0;i<=i1;i++,u+=duI,v+=dvI){
     const au=u<0?-u:u
     if(au>=1.56)continue
     // Round the toe and narrow the instep. Vehicle belts retain the
     // long parallel contact patches of the actual running surfaces.
     const instep=isBoot?1-.26*smooth(.36,0,Math.abs(u+.23))-.08*smooth(.2,.8,-u):1
     const av=(v<0?-v:v)/instep
     if(av>=1.56)continue
     let q: number
     if (isBoot) {
       // p=2.5 matches p=2.55 within <0.01 using hardware sqrt instead of 2x Math.pow,
       // and rejects exterior cells before the final root.
       const s = au * au * Math.sqrt(au) + av * av * Math.sqrt(av)
       if (s >= 2.992) continue
       q = Math.pow(s, 0.4)
     } else {
       const au2 = au * au, av2 = av * av
       const s = au2 * au2 + av2 * av2
       if (s >= 5.772) continue
       q = Math.sqrt(Math.sqrt(s))
     }
     const index=rowOff+i
     const load=pitched?soleLoad(heel,toe,.5+.5*u):1
     const pit=smooth(1.11,.47,q),rim=saturate(1-Math.abs(q-1.06)/.49)
     if(load===0||(!pit&&!rim))continue
     if(used+3+(pitched?1:0)<=room){
      scratch[used++]=index;scratch[used++]=pit;scratch[used++]=rim
      if(pitched)scratch[used++]=load
     }else used=room+1
     const cut=pit*df*load,bank=rim*bf*load
     if(cut>cutArr[index])cutArr[index]=cut
     if(bank>bankArr[index])bankArr[index]=bank
    }
   }
   if(used<=room){
    this.stencils.set(mark,scratch.slice(0,used))
    this.stencilWords+=used
   }
  }
  // Refilling an old trail does not change a stationary unit's live pressure.
  const cur=this.curContactRect
  if(redrawContacts){
   cur.x0=this.columns;cur.x1=-1;cur.z0=this.rows;cur.z1=-1
   for(const e of entities)if(e.hp>0)pressSnow(e,this.contact,this.columns,this.rows,this.cell,cur)
  }
  if(cur.x0<=cur.x1){
   if(cur.x0<dx0)dx0=cur.x0;if(cur.x1>dx1)dx1=cur.x1;if(cur.z0<dz0)dz0=cur.z0;if(cur.z1>dz1)dz1=cur.z1
   this.prevContactRect.x0=cur.x0;this.prevContactRect.x1=cur.x1;this.prevContactRect.z0=cur.z0;this.prevContactRect.z1=cur.z1
  }else{
   this.prevContactRect.x0=1;this.prevContactRect.x1=0;this.prevContactRect.z0=1;this.prevContactRect.z1=0
  }
  const settled=this.site&&'settle' in this.site
  const scale=settled?1:this.depth
  if(dx0<=dx1&&dz0<=dz1){
   const cols=this.columns,hasSite=Boolean(this.site)
   const base=this.base,cutArr=this.cut,bankArr=this.bank,contactArr=this.contact,data=this.data
   const invUnit=1/unitsPerByte
   for(let j=dz0;j<=dz1;j++){
    const rowOff=j*cols
    for(let i=dx0;i<=dx1;i++){
     const idx=rowOff+i
     const depression=cutArr[idx],omd=1-depression,berm=bankArr[idx]*omd*omd,press=contactArr[idx]
     const loose=base[idx]*scale
     const h=(loose*(1-.94*depression)+berm*Math.min(4,loose*.6))*(1-press)
     // Historical imprints survive a GM change, but a footprint cannot
     // paint white snow back onto a bare steel plate or wind-scoured soil.
     const cover=hasSite?smooth(0,1.2,loose):1
     const o=idx*4
     data[o]=Math.round(Math.max(0,Math.min(255,h*invUnit)))
     data[o+1]=Math.round(255*press*cover)
     data[o+2]=Math.round(255*depression*cover)
     data[o+3]=Math.round(Math.min(255,berm*650)*cover)
    }
   }
   this.lastDirty.x0=dx0;this.lastDirty.x1=dx1;this.lastDirty.z0=dz0;this.lastDirty.z1=dz1
  }else{
   this.lastDirty.x0=1;this.lastDirty.x1=0;this.lastDirty.z0=1;this.lastDirty.z1=0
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
