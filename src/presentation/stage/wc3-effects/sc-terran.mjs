import {CAST_EXTENTS} from '../../../domain/shared.ts'
import {hash,point,polar,sat} from './brush.mjs'
import {TAU,cycle,lift,lod,safeDir,flowBeads,crownHalo,columnShaft} from './spell-shared.mjs'
import {detonate,phaseIn,rim,shell,shot} from './sc-shared.mjs'
import {spark} from './flight.mjs'

// No vision query, no target association or selection collider. Locations are
// the same inexact samples as the minimap and last only as long as the view.
export function drawRadarSignals(b,signals,time,bounds){
  const k=cycle(time*1.65)
  for(const {x,y} of signals){
    if(x<0 || y<0)continue
    if(bounds && (x<bounds.x-44 || y<bounds.y-44 || x>bounds.x+bounds.w+44 || y>bounds.y+bounds.h+44))continue
    const p=b.floor(point(x,0,y),3)
    if(!Number.isFinite(p.y))continue
    b.arc(p,8,0,TAU,1.5,0xffdd88,.95,2,true)
    b.arc(p,12+k*28,0,TAU,1.15,0xffb135,1-k,2,true)
    b.glow(lift(p,5),10,0xffae37,.72)
  }
}

export function drawBroadcast(b,p,t,reduced){
  const centre=lift(p,29)
  b.glow(centre,7,0xffcb63,.9)
  for(let i=0;i<(reduced?1:2);i++){
    const u=cycle(t*.92+i*.5)
    for(let j=0;j<3;j++){
      const a=TAU*j/3+t*.54
      b.arc(centre,9+u*29,a,a+1.4,1.3-u*.6,0xffce72,(1-u)*.88,u*7)
    }
  }
}

// The countdown is predictive; the detonation is a separate, authoritative
// hit. A cancelled cast can only fade or break up, never erupt on its own.
function nuclear(b,s,t,u,f,hit){
  const {p,radius:r,pal,seed}=s
  if(hit){
    detonate(b,s,u,r)
    const heat=sat(1-u*1.5)
    const top=lift(p,22+94*Math.sqrt(u))
    columnShaft(b,s,p,16+u*26,top.y-p.y,pal,heat)
    if(!s.reduced){
      const spread=r*(.16+u*.43)
      for(let i=0;i<8;i++){
        const a=TAU*i/8+u*.5
        const q=polar(top,spread*.6,a,7*Math.cos(a*4))
        b.sprite('dust',q,spread*1.25,spread,u*57+i,0x674343,.87*(1-u),a,true)
        b.sprite('blast',q,spread*1.18,spread,Math.min(62,u*80+i),0xffb465,.92*heat,a)
      }
      b.arc(p,spread,0,TAU,2.5,0xffdd99,heat,top.y-p.y)
    }
    return
  }
  const k=.6+.4*Math.sin(t*(9+u*8))**2
  const laser=lift(p,6)
  b.ink.glow(laser,12,0x460000,.98)
  b.ink.glow(laser,7,0xff1400,1)
  b.glow(laser,23,0xff0710,k)
  b.glow(laser,5,0xfff5c4,.96)
  b.line(laser,lift(laser,58),1.25,0xff3426,.81,.32,0)
  const outer=Math.max(16,r)
  b.arc(p,outer,0,TAU,1.12,0xff2619,.53+.42*k,1,true)
  b.arc(p,outer-4,-Math.PI/2,TAU*(1-u)-Math.PI/2,1.7,0xffcd88,.84,1,true)
  if(!s.reduced)b.arc(p,CAST_EXTENTS.scx_shade_r.inner,0,TAU,.8,0xff4622,k*.72,1,true)
  for(let i=0;i<4;i++){
    const a=TAU*i/4
    const v=b.floor(polar(p,outer,a),2),w=b.floor(polar(p,outer*.8,a),2)
    b.ink.link(v,w,2.4,0x550704,.74)
    b.line(v,w,1.3,0xff4924,.95)
    b.line(polar(laser,9,a),polar(laser,16,a),1.1,0xff422c,k)
  }
  if(u>.87){
    const descent=1-sat((u-.87)/.13)
    const nose=lift(p,210*descent+3),tail=lift(nose,21)
    b.shard(tail,nose,4,[0xff4e2e,0xffecd1,0x4e3633],.96)
    b.line(tail,lift(tail,58),4,0xff5515,.8,.2,0)
    b.glow(tail,10,0xffc285,1)
  }
}

function artillery(b,s,t,u,f,hit){
  if(hit){detonate(b,s,u);return}
  const {p,pal,radius:r,plan}=s
  const k=cycle(t/(plan.shape==='salvo'?.6:1))
  rim(b,p,r,pal,.72,0,4)
  const landing=lift(p,3)
  b.arc(p,Math.max(5,r*(1-k)),0,TAU,1,pal[1],.5,2,true)
  if(k<.5)return
  const q=polar(landing,(1-k)*105,2.32,(1-k)*350)
  const tail=polar(q,18,2.32,60)
  b.line(q,tail,2.8,pal[0],1,.3,0)
  b.line(q,tail,1,pal[1],1,.1,0)
  b.glow(q,10,pal[0],.9)
}

function grenade(b,s,t,u,f,hit){
  if(hit){detonate(b,s,u);return}
  const {start,p,pal}=s
  b.arc(p,s.radius,0,TAU,1,pal[0],.5,1,true)
  b.arc(p,CAST_EXTENTS.scx_bastion_q.inner,0,TAU,.85,pal[1],.48,1,true)
  if(s.nativeFlight)return
  const ball=v=>{
    const q=start.clone().lerp(p,v)
    q.y+=v*(1-v)*155
    return q
  }
  const q=ball(u)
  b.ink.glow(q,6,0x2a312d,.95)
  b.glow(lift(q,3),6,pal[0],.96)
  b.line(ball(Math.max(0,u-.23)),q,.5,pal[1],0,1.5,.85)
}

function timeRift(b,s,t,u,f){
  const {p,pal,radius:r,seed}=s
  const phase=t*.45
  rim(b,p,r,pal,.83*f,phase)
  const n=lod(s,14,6)
  // Phase-shifted vertical panes form a broken hemisphere. No opaque cap.
  for(let j=0;j<n;j++){
    const a=phase+TAU*j/n,dy=hash(seed+j)*.35+.42
    const bottom=b.floor(polar(p,r*.96,a),2)
    const top=polar(p,r*.6,a+.23,r*dy)
    const width=TAU/n*.41
    b.light.quad(bottom,b.floor(polar(p,r*.96,a+width),2),polar(p,r*.6,a+.23+width,r*dy),top,pal[0],.16*f,0)
    b.line(bottom,top,.86,pal[0],.4*f,.22,0)
    b.line(bottom,b.floor(polar(p,r*(j%2?.86:.76),a),2),1.1,pal[1],.72*f)
  }
  b.arc(p,r*.72,-phase*2,3-phase*2,.64,pal[1],.48*f,3,true)
}

function penetrator(b,s,t,u,f,hit){
  if(hit){spark(b,s.impact??lift(s.p,16),s.pal,u,14,s.seed,lod(s,7,3));return}
  const {p,start,pal}=s
  const angle=safeDir(start,p)+Math.PI*.5
  shot(b,s,u,1.42)
  if(!s.reduced)for(let i=1;i<7;i++){
    const q=start.clone().lerp(lift(p,15),i/7)
    for(const sign of [1,-1]){
      const edge=polar(q,sign*s.radius*(.2+.8*u),angle)
      b.line(edge,polar(edge,9,angle-Math.PI/2),1.1,pal[0],.75*(1-u),.1,0)
    }
  }
}

function hyperion(b,s,t,u,f,hit){
  const {p,pal,start}=s
  if(hit){columnShaft(b,s,p,32,128,pal,f);return}
  let a=safeDir(start,p)
  if(s.route) {
    const {start:entry,to}=s.route
    a=Math.atan2(to.y-entry.y,to.x-entry.x)
    const count=lod(s,14,7)
    for(let i=0;i<count;i++){
      const d=i/count
      const left=b.floor(point(entry.x+(to.x-entry.x)*d,0,entry.y+(to.y-entry.y)*d),3)
      const tip=polar(left,Math.hypot(to.x-entry.x,to.y-entry.y)*.5/count,a)
      b.line(left,b.floor(tip,3),1.1,pal[0],f*(.38+.55*cycle(2*u-d+1)))
    }
    const arrival=b.floor(point(entry.x,0,entry.y),5)
    b.arc(arrival,26*(1-u)+3,0,TAU,1.6,pal[1],.87*f,3,true)
  }
  const size=Math.min(s.radius,55)
  const centre=lift(p,56)
  b.arc(centre,size*(.62+.38*u),0,TAU,1.6,pal[1],.72*f)
  for(let i=0;i<4;i++){
    const tip=polar(centre,size*.65-i*size*.43,a)
    const q=polar(tip,size*.45,a+Math.PI)
    const alpha=cycle(t*1.8+i*.25)*f
    for(const d of [-1,1])b.line(polar(q,d*size*.34,a+Math.PI/2),tip,2.1,pal[0],alpha)
  }
  if(!s.reduced)columnShaft(b,s,p,17,80,pal,f*.7)
}

function dominate(b,s,t,u,f){
  const {p,pal,start}=s
  crownHalo(b,p,43,12,t*2,pal,f,5)
  if(t<.64 && start.distanceTo(p)>35)flowBeads(b,start,lift(p,41),t,pal,sat(1-t/.64),4,18,2)
}

function emitter(b,s,t,u,f,hit){
  const {p,pal}=s
  if(hit){detonate(b,s,u,32,false);return}
  const age=cycle(t*.8)
  const beacon=lift(p,39)
  b.line(p,beacon,2,pal[1],.3*f,1,.92*f)
  b.glow(beacon,10,pal[0],f)
  for(let i=0;i<3;i++){
    const a=t+TAU*i/3
    b.arc(p,12+age*46,a,a+1.7,1.2,pal[0],f*(1-age),32-age*27)
  }
}

function overdrive(b,s,t,u,f){
  for(const sign of [-1,1]){
    const a=sign*Math.PI/2+t*1.4
    for(let j=0;j<3;j++)b.arc(s.p,19+j*3.6,a,a+1.66,1,s.pal[0],f*(1-j*.2),3,true)
  }
  b.glow(lift(s.p,18),21,s.pal[0],(.32+.17*Math.sin(t*19))*f)
}

function muster(b,s,t,u,f){
  const p=s.p
  const r=s.cue==='spawn'?13:28
  rim(b,p,r,s.pal,f,0,4)
  for(const d of [-1,1]){
    const foot=polar(p,d*r*.46,0,2)
    b.line(foot,lift(foot,97*(1-u)),1.8,s.pal[0],f,.5,0)
    b.glow(foot,10,s.pal[1],.8*f)
  }
}

export const terranSpells={
  penetrator,timeRift,hyperion,frag:grenade,overdrive,
  lead:(b,s,t,u)=>s.cue==='pulse' ? shot(b,s,u,.64) : detonate(b,s,u,13,false),
  odin:shell,salvo:artillery,snipe:(b,s,t,u)=>shot(b,s,u,.85),
  dominate,cloak:phaseIn,nuclear,muster,artillery,emitter,
}
