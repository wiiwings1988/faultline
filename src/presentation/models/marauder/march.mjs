// 01B3 • original armoured march. One complete stride is a right and a left
// strike. The cadence follows distance on the interpolated battlefield, not
// mixer time, weapon speed, terrain height or the render frame rate.
import {MathUtils} from 'three'
const {clamp,smoothstep,damp}=MathUtils
const tau=Math.PI*2
export const stride=3.10
// Each step settles 12% of the way through, holds for 15%, then rolls
// forward. The velocity is continuous at both ends of the planted pose.
const plant=.12
export const plantFraction=.15
const edge=.18

// Cubic ease in one normalised interval. The tangent through the loaded
// portion is exactly -stride, so a straight advance cancels the sole's motion.
function arc(t,y0,y1,m0,m1){
  return y0+(y1-y0)*t*t*(3-2*t)+t*(1-t)*(m0*(1-t)-m1*t)
}

function settleOffset(step){
  // Signed distance to the closest touchdown, including its approach
  // from the preceding step. Return to the travel clock by mid-stance.
  const t=step-plant-Math.round(step-plant)
  const abs=Math.abs(t),hold=plantFraction/2
  if(abs>=edge)return 0
  if(abs<=hold)return -t
  const d=arc((abs-hold)/(edge-hold),0,edge,0,edge-hold)
  return Math.sign(t)*(d-abs)
}

export class SiegeMarch {
  phase=0
  pose=0
  offset=0
  weight=0
  pressure=0
  sway=0
  twist=0
  x
  z
  #still=0
  constructor(scale=32){this.scale=scale}

  advance(e,dt,moving){
    const valid=Number.isFinite(e.x)&&Number.isFinite(e.y)
    const first=this.x===undefined
    const travelled=valid&&!first?Math.hypot(e.x-this.x,e.y-this.z)/this.scale:0
    if(valid){
      if(first && e.id%2===0)this.phase=.5
      this.x=e.x
      this.z=e.y
    }
    if(e.halted||dt<=0)return
    // A new visibility sample or transport exit must not play missed steps.
    const distance=travelled<1.2?travelled:0
    if(moving && distance>0)this.phase=(this.phase+distance/stride)%1
    this.#still=moving && distance<.0001?this.#still+dt:0
    const drive=moving && this.#still<.095
    this.weight=damp(this.weight,Number(drive),drive?21:18,dt)
    if(this.weight<.001)this.weight=0
    if(this.weight>.999)this.weight=1
    // Move the visual pelvis and both soles together relative to the
    // travelling actor. A frozen pose alone would slide across the ground.
    const shift=settleOffset(2*this.phase)/2
    this.pose=(this.phase+shift+1)%1
    this.offset=shift*stride
    const beat=(this.pose*2)%1
    this.pressure=this.weight*smoothstep(beat,0,plant)*(1-smoothstep(beat,.20,.76))
    this.sway=-this.weight*Math.cos(tau*(this.pose-.215))
    this.twist=this.weight*Math.cos(tau*(this.pose+.022))
  }

  // Per-leg coordinates are in model space. Hold the boot low, roll over
  // the tread break, swing it out just enough to clear the other greave.
  foot(s){
    const u=(this.pose+(s.sign>0 ? .5 : 0))%1
    // Keep the trailing toe down until the leading foot is fully planted.
    const release=.5+plant/2
    const swing=clamp((u-release)/(1-release),0,1)
    const sweep=Math.sin(Math.PI*swing)
    let forward
    if(u<.14) forward=arc(u/.14,.274,.218,0,-.14*stride)
    else if(u<.29) forward=.218-(u-.14)*stride
    else if(u<.49) forward=arc((u-.29)/.20,-.247,-.323,-.20*stride,0)
    else forward=arc(swing,-.323,.274,0,0)
    const rear=smoothstep(u,.29,.49)*(1-smoothstep(u,release,.78))
    const heel=1-smoothstep(u,0,plant/2)+smoothstep(u,.83,.974)
    const pitch=.465*rear-.121*heel
    const lift=.093*sweep*sweep+.022*Math.sin(Math.PI*smoothstep(u,release,.72))
    // Roll about the toe hinge on push-off and the heel edge on touchdown.
    const toe=.142,heelEdge=.154
    const height=.1165*Math.cos(pitch)+Math.sin(pitch)*(pitch<0?-heelEdge:toe)
    s.footX=s.sign*(.163+.012*sweep*sweep)
    s.footY=height+lift
    s.footZ=forward+.034*rear+this.offset
    s.pitch=pitch
    s.toePitch=pitch-.465*rear*(1-smoothstep(u,release,.68))
  }
}
