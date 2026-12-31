import type {Order} from './actor.ts'
import type {Entity, OrderPathPoint, Pos} from './shared.ts'

// One order per patrol click. The first order is always the active leg.
// On crossing a waypoint it rotates behind the turn point. At the turn
// all legs reverse together, without inserting commands into the queue.
export type PatrolLeg = {
  from?: Pos
  pending?: boolean
  grouped?: boolean
  end: boolean
  returning: boolean
}

export function patrolCenter(group: readonly Pos[]): Pos | undefined {
  if (group.length<2) return
  let x=0,y=0
  for (const p of group) {x+=p.x;y+=p.y}
  return {x:x/group.length,y:y/group.length}
}

export function startPatrol(order:Order,at:Pos):void {
  const leg=order.patrol!
  leg.pending=false
  order.originX=at.x
  order.originY=at.y
  // A group returns to its individual arrival slots, but the HUD shows
  // the previous common click once instead of a fan of commands.
  if (!leg.grouped || !leg.from) leg.from={x:at.x,y:at.y}
}

export function appendPatrol(queue: Order[],at: Pos,dest: Pos,click: Pos,center?:Pos):void {
  const last=queue[queue.length-1]
  if (!last?.patrol) {
    // A previous order may finish at a moving target or be interrupted.
    // Only use a known point for the preview until this leg actually starts.
    const from=last ? last.commandPoint : center ?? {x:at.x,y:at.y}
    queue.push({action:'patrol',x:dest.x,y:dest.y,commandPoint:click,
      originX:at.x,originY:at.y,patrol:{from,pending:!!last,grouped:!!center,end:true,returning:false}})
    return
  }
  let start=queue.length-1
  while (start>0 && queue[start-1].patrol) start--
  let turn=start
  while (turn<queue.length-1 && !queue[turn].patrol!.end) turn++
  const end=queue[turn]
  const first=queue[turn+1] ?? queue[start]
  if (end.patrol!.returning) {
    // New clicks extend the original outward route even on the way home.
    queue.splice(turn+1,0,{action:'patrol',x:first.originX,y:first.originY,
      commandPoint:first.patrol!.from,originX:dest.x,originY:dest.y,
      patrol:{from:click,end:false,returning:true}})
  } else {
    end.patrol!.end=false
    queue.splice(turn+1,0,{action:'patrol',x:dest.x,y:dest.y,commandPoint:click,
      originX:end.x,originY:end.y,patrol:{from:end.commandPoint,end:true,returning:false}})
  }
}

function closed(first:Order,last:Order):boolean {
  const start=first.patrol?.from, end=last.commandPoint
  if (first===last || !start || !end || last.patrol?.returning) return false
  // The same 14-unit arrival radius is used by the patrol movers.
  const dx=end.x-start.x, dy=end.y-start.y
  return dx*dx+dy*dy<=14*14
}

function reverse(order:Order,at:Pos):void {
  const x=order.x,y=order.y
  order.x=order.originX ?? at.x
  order.y=order.originY ?? at.y
  order.originX=x
  order.originY=y
  if (order.patrol) {
    const dest=order.commandPoint
    order.commandPoint=order.patrol.from
    order.patrol.from=dest
    order.patrol.returning=!order.patrol.returning
  }
}

// False delegates ordinary completion (including route and target cleanup)
// to Actor.finish. Script-authored patrols keep their original two endpoints.
export function patrolArrival(queue:Order[],at:Pos):boolean {
  const step=queue[0]
  if (!step.patrol) {
    reverse(step,at)
    return true
  }
  const after=queue.findIndex(order=>!order.patrol)
  if (after!==-1) {
    // A non-patrol command terminates repetition. At the turn discard just
    // the already visited legs, leaving the entire later queue in place.
    if (step.patrol.end && after>1) queue.splice(1,after-1)
    return false
  }
  queue.push(queue.shift()!)
  if (step.patrol.end && !closed(queue[0],step)) {
    step.patrol.end=false
    queue.reverse()
    for (const order of queue) reverse(order,at)
    queue[queue.length-1].patrol!.end=true
  }
  return true
}

// The only source of target coordinates is this viewer's filtered snapshot.
// No actor references, mutable command points or internal detours leave here.
export function projectOrderPath(orders:readonly Order[],visible:ReadonlyMap<number,Entity>): OrderPathPoint[] | undefined {
  let path:OrderPathPoint[]|undefined
  let gap=false
  function add(action:OrderPathPoint['action'],p:Pos,target?:number,returning?:boolean,patrolStart?:Pos) {
    const item:OrderPathPoint={action,x:p.x,y:p.y}
    if (target!=null) item.target=target
    if (returning) item.returning=true
    if (patrolStart) item.patrolStart={x:patrolStart.x,y:patrolStart.y}
    if (gap) item.breakBefore=true
    gap=false
    path??=[]
    path.push(item)
  }
  for (let i=0;i<orders.length;i++) {
    const order=orders[i]
    if (order.patrol) {
      let turn=i
      while (orders[turn+1]?.patrol && !orders[turn].patrol!.end) turn++
      let after=turn+1
      while (orders[after]?.patrol) after++
      const first=turn+1<after ? turn+1 : i
      const loop=after===orders.length && closed(orders[first],orders[turn])
      for (let j=i;j<=(loop ? after-1 : turn);j++) {
        const leg=orders[j]
        // The moving unit may be halfway along this same leg on the way
        // back. Emit the full active leg only for a repeating patrol.
        const start=j===0 && after===orders.length ? leg.patrol!.from : undefined
        if (leg.commandPoint) add('patrol',leg.commandPoint,undefined,leg.patrol!.returning,start)
      }
      if (after===orders.length && !loop) {
        // Walk the directed legs backwards from the turn, including any
        // completed legs now stored behind it.
        let j=turn
        for (let n=i;n<after;n++) {
          const leg=orders[j].patrol!
          if (leg.from) add('patrol',leg.from,undefined,!leg.returning)
          j=j===i ? after-1 : j-1
        }
      }
      i=after-1
    } else if (order.action==='attack') {
      const target=order.target==null ? undefined : visible.get(order.target)
      if (target) add('attack',target,target.id)
      else gap=true
    } else if (order.action==='move' || order.action==='advance' || order.action==='patrol') {
      if (order.commandPoint) add(order.action,order.commandPoint)
      else if (order.x!=null && order.y!=null) add(order.action,{x:order.x,y:order.y})
      else gap=true
      if (order.action==='patrol' && order.originX!=null && order.originY!=null) {
        add('patrol',{x:order.originX,y:order.originY},undefined,true)
        // A legacy script patrol does not yield to a queued destination.
        break
      }
    } else gap=true
  }
  return path
}

// A whole selection shares the command point but keeps individual formation
// slots. Reuse detached simple paths only within this one viewer's snapshot.
export class OrderPathProjection {
  private readonly visible:ReadonlyMap<number,Entity>
  private singles?:Map<Pos|number,readonly OrderPathPoint[]>

  constructor(visible:ReadonlyMap<number,Entity>) { this.visible=visible }

  read(orders:readonly Order[]|undefined):readonly OrderPathPoint[]|undefined {
    if (!orders?.length) return
    const head=orders[0]
    if (orders.length>1 || head.action==='patrol') return projectOrderPath(orders,this.visible)
    const action=head.action
    if (action!=='move' && action!=='advance' && action!=='attack') return
    const key=action==='attack' ? head.target : head.commandPoint
    if (key==null) return projectOrderPath(orders,this.visible)
    const cached=this.singles?.get(key)
    if (cached && cached[0].action===action) return cached
    const point=typeof key==='number' ? this.visible.get(key) : key
    if (!point) return
    const item:OrderPathPoint={action,x:point.x,y:point.y}
    if (typeof key==='number') item.target=key
    const path=[item]
    this.singles??=new Map()
    this.singles.set(key,path)
    return path
  }
}
