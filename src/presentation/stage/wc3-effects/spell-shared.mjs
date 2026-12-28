// PLACEHOLDER_WC3: deterministic world-space helpers shared by the faction
// spell modules. Every helper is stateless and driven solely by match time `t`
// and event `seed`, preserving exact replay/pause determinism and finite bounds.
import {point,polar,sat,hash} from './brush.mjs'

export const TAU=Math.PI*2
export const cycle=n=>n-Math.floor(n)
export const lift=(p,h)=>point(p.x,p.y+h,p.z)
export const lod=(s,full,low=Math.max(2,Math.ceil(full*.45)))=>s?.reduced?low:full
export const floorSpread=(b,p,r,k,h=2)=>b.floor(polar(p,r*Math.sqrt(hash(k)),TAU*hash(k+7)),h)

export function safeDir(from,to) {
  const dx=to.x-from.x, dz=to.z-from.z
  return dx*dx+dz*dz>1e-6 ? Math.atan2(dz,dx) : 0
}

export function safeSpan(from,to) {
  return Math.hypot(to.x-from.x,to.y-from.y,to.z-from.z)
}

// Smooth onset -> sustain -> closing envelope so persistent fields and buffs
// read with a clear cast beat, steady cadence, and clean dissipation.
export function rhythm(t,life,attack=6,release=3.6) {
  const open=sat(t*attack)
  const close=life>0?sat((life-t)*release):1
  return open*close
}

export function lightPulse(b,s,p,color,intensity,reach=92) {
  if(!s?.reduced && intensity>.08) b.pulse(p,color,intensity,reach)
}

// Undulating ribbon between two world anchors (used by Healing Wave, Siphon
// Mana, Spirit Link, Possession, Moon Well replenishment, etc.).
export function waveRibbon(b,from,to,t,pal,alpha,opts={}) {
  const {strands=2,steps=14,amp=8,arc=14,width=1.4,speed=5,phase=0}=opts
  const [edge,hot]=pal
  for(let k=0;k<strands;k++) {
    let prev=from
    const offset=phase+k*TAU/Math.max(1,strands)
    for(let i=1;i<=steps;i++) {
      const u=i/steps, env=Math.sin(Math.PI*u)
      const q=from.clone().lerp(to,u)
      const sway=amp*env*Math.sin(u*8-t*speed+offset)
      const ang=safeDir(from,to)+Math.PI/2
      q.x+=Math.cos(ang)*sway
      q.z+=Math.sin(ang)*sway
      q.y+=env*arc+env*amp*.45*Math.cos(u*6-t*speed+offset)
      b.line(prev,q,width*(1.35-.45*k),k===0?hot:edge,alpha*(k===0?.92:.62))
      prev=q
    }
  }
}

// Travelling energy packets flowing strictly from `from` -> `to` so players
// can immediately read transfer direction (drain vs feed).
export function flowBeads(b,from,to,t,pal,alpha,count=3,arc=14,speed=1.5,size=7) {
  const [edge,hot]=pal
  for(let i=0;i<count;i++) {
    const u=cycle(t*speed+i/count)
    const env=Math.sin(Math.PI*u)
    const q=from.clone().lerp(to,u)
    q.y+=env*arc
    const tail=from.clone().lerp(to,Math.max(0,u-.09))
    tail.y+=Math.sin(Math.PI*Math.max(0,u-.09))*arc
    b.line(tail,q,size*.2,edge,alpha*.25,size*.34,alpha*.88)
    b.glow(q,size,edge,alpha*.72)
    b.glow(q,size*.44,hot,alpha*.95)
  }
}

// Overhead crown / halo ring kept compact above the unit's head so buffed or
// cursed armies remain crisp and unobstructed in group fights.
export function crownHalo(b,p,height,radius,rot,pal,alpha,spokes=4,tilt=3) {
  const [edge,hot]=pal
  const head=lift(p,height)
  b.arc(head,radius,0,TAU,.72,edge,alpha*.78)
  for(let i=0;i<spokes;i++) {
    const a=rot+i*TAU/spokes
    const rim=polar(head,radius,a,Math.sin(a*2)*tilt*.35)
    const tip=polar(head,radius*1.26,a,tilt)
    b.line(rim,tip,1.05,hot,alpha*.9,.22,0)
    b.glow(rim,3.6,edge,alpha*.64)
  }
}

// Tapered vertical light column with optional reduced-mode simplification.
export function columnShaft(b,s,p,r,h,pal,alpha) {
  const [edge,hot]=pal
  const top=lift(p,h)
  const planes=s?.reduced?[0]:[0,Math.PI/2]
  for(const a of planes) {
    b.light.quad(polar(p,r,a),polar(p,-r,a),polar(top,-r*.52,a),polar(top,r*.52,a),edge,alpha*.26,0)
  }
  b.glow(lift(p,8),r*1.65,edge,alpha*.55)
  if(!s?.reduced) b.sprite('flash',lift(p,h*.38),r*3.2,h*.78,0,hot,alpha*.36)
  b.line(p,top,r*.13,hot,alpha*.94,.5,0)
}
