import { detAtan2, detCos, detHypot, detSin } from './det-math.ts'
// Distances use simulation units, time uses seconds, yaw runs from +x toward +y.
// Step once per fixed simulation tick. No renderer, clock or RNG.
const UNITS_PER_METRE = 13
// Fixed forward offsets from the feet, measured on the posed low LOD.
// Neither animation nor frame rate may modify combat range.
const basicOffset=18.5, pushOffset=22
const length=10*UNITS_PER_METRE
export const FIREBAT = {
  unitsPerMetre: UNITS_PER_METRE,
  reach: pushOffset+length, maxReach: pushOffset+11.5*UNITS_PER_METRE,
  halfWidth: 22, maxHalfWidth: 44, originRatio: .5, minOriginHalfWidth: 20,
  dps: 40, maxDps: 50, heatSeconds: 6, coolSeconds: 4, ventSeconds: 2, pushSpeed: .75,
  basicReach: basicOffset+length, basicHalfWidth: length*(1.2/4)/2, basicDps: 14
} as const

export type FirebatState = {
  mode: 'idle'|'basic'|'push'|'vent'
  heat: number
  yaw: number
  timer: number // Remaining seconds of forced venting.
}

const EPS = 1e-9
const remaining = (n:number) => n<EPS ? 0 : n

export function makeFirebat():FirebatState {
  return {mode:'idle', heat:0, yaw:0, timer:0}
}

type Selection = {x:number, y:number, firebat?:Pick<FirebatState,'mode'>}

// A mixed selection uses only eligible casters. Never aim individual units
// at one point: the formation must retain parallel lanes while strafing.
export function groupPushYaw(units:readonly Selection[], x:number, y:number):number|null {
  if(!Number.isFinite(x)||!Number.isFinite(y))return null
  let cx=0,cy=0,count=0
  for(const u of units){
    const s=u.firebat
    if(!s||s.mode==='push'||s.mode==='vent')continue
    cx+=u.x; cy+=u.y; count++
  }
  if(!count)return null
  const dx=x-cx/count,dy=y-cy/count
  return detHypot(dx,dy)>EPS ? detAtan2(dy,dx) : null
}

export function startPush(s:FirebatState, yaw:number):void {
  if(!Number.isFinite(yaw)||s.mode==='push'||s.mode==='vent')return
  s.mode='push'
  s.yaw=yaw
  s.timer=0
}

export function stopPush(s:FirebatState):void {
  if(s.mode!=='push')return
  // The last hot tick can still deal damage. A stop command between that
  // tick and the next one must not bypass the forced vent.
  if(s.heat>=1){
    s.mode='vent'
    s.timer=FIREBAT.ventSeconds
  }else{
    s.mode='idle'
    s.timer=0
  }
}

export function fireProfile(s:FirebatState){
  const f=FIREBAT
  if(s.mode==='basic')return {reach:f.basicReach,halfWidth:f.basicHalfWidth,speed:0}
  // Idle and vent expose preview dimensions, without applying the speed cost.
  return {
    reach:f.reach+(f.maxReach-f.reach)*s.heat,
    halfWidth:f.halfWidth+(f.maxHalfWidth-f.halfWidth)*s.heat,
    speed:s.mode==='push'?f.pushSpeed:1
  }
}

/** Advance by a simulation tick. The returned damage belongs to the updated
 * mode and yaw. The caller tests each enemy once, independent of arm count. */
export function stepFirebat(s:FirebatState, dt:number, basicYaw:number|null):number {
  if(!Number.isFinite(dt)||dt<=0)return 0
  const f=FIREBAT
  if(s.mode==='push'&&s.heat>=1)stopPush(s)
  if(s.mode==='vent'){
    s.timer=remaining(s.timer-dt)
    s.heat=s.timer/f.ventSeconds
    if(!s.timer)s.mode='idle'
    return 0
  }
  if(s.mode==='push'){
    const from=s.heat
    const duration=Math.min(dt,(1-from)*f.heatSeconds)
    const next=from+duration/f.heatSeconds
    s.heat=next>1-EPS?1:next
    // Integrate the linear ramp; the same six seconds have the same damage
    // at 20 and 60 Hz. Stop at the heat cap even on the final fractional tick.
    return duration*(f.dps+(f.maxDps-f.dps)*(from+s.heat)*.5)
  }
  s.heat=remaining(s.heat-dt/f.coolSeconds)
  // Direct movement and loss of contact both clear aim before this step's movement.
  if(basicYaw===null||!Number.isFinite(basicYaw)){
    s.mode='idle'
    return 0
  }
  s.mode='basic'
  s.yaw=basicYaw
  return f.basicDps*dt
}

/** Single arm: clip a straight strip by the range circle. The closest point
 * on its curved end must also lie between the sides. Otherwise the nearest
 * point is on a side segment (including its endpoints). */
function inBasic(x:number,y:number,radius:number,reach:number,halfWidth:number) {
  const d=detHypot(x,y)
  if(x>=0 && (y<=halfWidth || y*reach<=halfWidth*d))return d<=reach+radius+EPS
  const end=Math.sqrt(reach*reach-halfWidth*halfWidth)
  const closest=Math.max(0,Math.min(x,end))
  return (x-closest)**2+Math.max(0,y-halfWidth)**2<=radius*radius+EPS
}

/** The push keeps its widening trapezoid. Project onto the sloped side
 * segment for corner hits instead of expanding both axes. */
export function inFlame(s:FirebatState, dx:number, dy:number, radius:number):boolean {
  if(s.mode!=='push'&&s.mode!=='basic')return false
  const {reach,halfWidth}=fireProfile(s)
  const c=detCos(s.yaw),sn=detSin(s.yaw)
  const x=dx*c+dy*sn, y=Math.abs(dy*c-dx*sn)
  if(x < -radius-EPS||x>reach+radius+EPS||y>halfWidth+radius+EPS)return false
  if(s.mode==='basic')return inBasic(x,y,radius,reach,halfWidth)
  const near=Math.max(FIREBAT.minOriginHalfWidth,halfWidth*FIREBAT.originRatio),rise=halfWidth-near
  if(y<=near+rise*Math.max(0,Math.min(x/reach,1))+EPS)return true
  const t=Math.max(0,Math.min((x*reach+(y-near)*rise)/(reach*reach+rise*rise),1))
  return (x-t*reach)**2+(y-near-t*rise)**2<=radius*radius+EPS
}
