// Ground-floor walking in the tavern's X/Z frame. This is a local menu
// interaction, independent of the match map, unit selection and commands.
import {gramophoneSite as deck} from './gramophone.mjs'
import {festival,tables} from './venue.mjs'
import {occupied,stationaryGuests} from './guests.mjs'
import {seatFrame} from './tables.mjs'

export const hallSpawn=Object.freeze({x:0,z:8.89}) // brass compass in hall.mjs
const clearance=.5
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
const distance2=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2
const sideLimit=18.43,backLimit=-12.15,frontLimit=11.05
const interior=(x,z)=>({x:clamp(x,-sideLimit,sideLimit),z:clamp(z,backLimit,frontLimit)})
const circles=[],boxes=[]
function circle(x,z,r){circles.push({x,z,r:r+clearance})}
function box(left,back,right,front){
  boxes.push({l:left-clearance,b:back-clearance,r:right+clearance,f:front+clearance})
}

circle(festival.x,festival.z,festival.r)
for(const table of tables){
  if(table.storey)continue
  circle(table.x,table.z,table.r)
  for(let i=0;i<(table.kind==='duel'?2:4);i++){
    const seated=occupied.get(table)?.has(i)
    const at=seatFrame(table,i,seated)
    circle(table.x+at.x,table.z+at.z,seated ? .64 : .57)
  }
}
for(const {x,z,r} of stationaryGuests)circle(x,z,r)

// The two exhibits flanking the central aisle (collection.mjs).
circle(-3.25,7.9,1.03)
circle(3.25,7.9,.84)
circle(2.73,8.33,.42)
circle(12.63,-11.89,.54) // keg behind the gramophone
circle(12.06,-10.75,.43)
circle(-1.75,-12.27,.27)
circle(-8.65,-12.1,.27)
// Counter and stools, map bench, rear lounge, plants and barrel clusters.
box(1.6,-13.6,10.84,-9.04)
box(deck.x-deck.width/2,deck.z-deck.depth/2,deck.x+deck.width/2,deck.z+deck.depth/2)
for(const x of [2.74,3.82,4.9,6.2,7.48,9.25,10.31])circle(x,-8.4+.068*Math.sin(x*14),.37)
box(-8.29,-11,-2.49,-9.09)
for(const side of [-1,1])circle(-5.39+.816*side,-8.55,.38)
box(-1.19,-13.6,1.16,-12.28)
box(-19.5,-13.6,-11.53,-5.73)
for(const side of [-1,1])for(const z of [-2.16,7.07]){
  circle(18.24*side,z,.46)
  circle(17.65*side,z+1.08,.49)
  circle(18.5*side,z+1.15,.38)
}

// Reuse the actual stair centreline, including its curves and landing.
const fixedCount=circles.length
let grid
export function setHallStairs(path){
  circles.length=fixedCount
  for(const {x,z} of path)circle(x,z,1.11)
  grid=undefined
}

// Segment against expanded footprints. Use the same test for direct clicks,
// route simplification and manual steering, even at a low render rate.
function hit(a,b,pad=0){
  const dx=b.x-a.x,dz=b.z-a.z,d2=dx*dx+dz*dz
  for(const c of circles){
    const x=c.x-a.x,z=c.z-a.z
    const t=d2?clamp((x*dx+z*dz)/d2,0,1):0
    if((x-dx*t)**2+(z-dz*t)**2<(c.r+pad)**2)return c
  }
  for(const q of boxes){
    if(Math.max(a.x,b.x)<=q.l-pad||Math.min(a.x,b.x)>=q.r+pad||
       Math.max(a.z,b.z)<=q.b-pad||Math.min(a.z,b.z)>=q.f+pad)continue
    if(!dx||!dz)return q
    const u=(q.l-pad-a.x)/dx,v=(q.r+pad-a.x)/dx
    const w=(q.b-pad-a.z)/dz,y=(q.f+pad-a.z)/dz
    if(Math.max(Math.min(u,v),Math.min(w,y),0)<Math.min(Math.max(u,v),Math.max(w,y),1))return q
  }
}

export function walkStep(from,dx,dz){
  const goal=interior(from.x+dx,from.z+dz)
  const obstacle=hit(from,goal)
  if(!obstacle)return goal
  if('x' in obstacle){
    // Keep the tangential component around a rounded obstacle.
    const x=from.x-obstacle.x,z=from.z-obstacle.z
    const dot=(dx*x+dz*z)/(x*x+z*z||1)
    const slide=interior(from.x+dx-dot*x,from.z+dz-dot*z)
    if(!hit(from,slide))return slide
  }
  for(const p of [{x:goal.x,z:from.z},{x:from.x,z:goal.z}]){
    if(distance2(from,p)>0&&!hit(from,p))return p
  }
  return {x:from.x,z:from.z}
}

// Only build the coarse floor graph on a blocked click. Leave a perimeter
// of unused cells to prevent row wrapping. All routes are pulled taut with
// continuous line-of-sight checks before being handed to the player.
const step=.32,halfW=Math.ceil(sideLimit/step)+1,halfH=Math.ceil(-backLimit/step)+1
const stride=2*halfW+1,size=stride*(2*halfH+1)
const directions=[1,-1,stride,-stride,stride+1,stride-1,-stride+1,-stride-1]
function floorGrid(){
  const points=new Array(size)
  for(let i=0;i<size;i++){
    const p={x:(i%stride-halfW)*step,z:(Math.floor(i/stride)-halfH)*step}
    if(Math.abs(p.x)>sideLimit||p.z<backLimit||p.z>frontLimit)continue
    if(!hit(p,p,.04))points[i]=p
  }
  return points
}

export function walkPath(from,to){
  const goal=interior(to.x,to.z)
  if(distance2(from,goal)<1e-8)return []
  if(!hit(from,goal))return [goal]
  const points=grid??=floorGrid()
  let start=-1,best=Infinity
  for(let i=0;i<size;i++){
    if(!points[i])continue
    const d=distance2(from,points[i])
    if(d<best&&!hit(from,points[i])){start=i;best=d}
  }
  if(start===-1)return []
  const previous=new Int16Array(size).fill(-1),queue=new Int16Array(size)
  let head=0,tail=0,end=start
  previous[start]=start
  queue[tail++]=start
  best=distance2(from,goal)
  while(head<tail){
    const i=queue[head++]
    const d=distance2(points[i],goal)
    if(d<best){best=d;end=i}
    if(d<step*step*.5&&!hit(points[i],goal))break
    for(const delta of directions){
      const j=i+delta
      if(!points[j]||previous[j]!==-1)continue
      // A diagonal may not squeeze between two touching chair backs.
      if(Math.abs(delta)>1&&Math.abs(delta)!==stride){
        const row=Math.sign(delta)*stride
        if(!points[i+row]||!points[j-row])continue
      }
      previous[j]=i
      queue[tail++]=j
    }
  }
  if(best>=distance2(from,goal))return []
  const reverse=[]
  if(!hit(points[end],goal))reverse.push(goal)
  for(let i=end;i!==start;i=previous[i])reverse.push(points[i])
  reverse.push(points[start])
  const path=[]
  let at=from
  for(let i=reverse.length-1;i>=0;){
    let j=0
    while(j<=i&&hit(at,reverse[j]))j++
    if(j>i)break
    at=reverse[j]
    path.push({x:at.x,z:at.z})
    i=j-1
  }
  return path
}
