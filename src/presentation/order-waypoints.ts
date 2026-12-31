import type {Entity,Frame,Pos} from '../domain/shared.ts'

export type OrderStyle='move'|'attack'|'patrol'
export type Anchor=Pos & {key:string,follow?:number}
export type Waypoint=Anchor & {style:OrderStyle}
export type WaypointLink={from:Anchor,to:Waypoint,sharedStart:boolean}
export type WaypointPlan={points:Waypoint[],links:WaypointLink[]}

// Both displays read the same public order centres. A moving attack target
// has a stable identity, but only its current visible pose is ever used.
export function collectWaypoints(frame:Frame,selection:readonly Entity[]):WaypointPlan {
  const marks=new Map<string,Waypoint>()
  const lines=new Map<string,WaypointLink>()
  const starts=new Map<string,WaypointLink[]>()
  let visible:Map<number,Entity>|undefined
  for (const e of selection) {
    if (e.team!==(frame.viewerTeam ?? 0) || e.hp<=0 || !e.orderPath?.length) continue
    let prev:Anchor|undefined={key:'u'+e.id,follow:e.id,x:e.x,y:e.y}
    for (const order of e.orderPath) {
      if (order.breakBefore) prev=undefined
      else if (order.patrolStart) {
        const {x,y}=order.patrolStart
        prev={x,y,key:x+','+y}
      }
      const style=order.action==='advance' ? 'attack' : order.action
      const target=order.target
      let pos:Pos=order
      if (target!=null) {
        visible??=new Map(frame.entities.map(a=>[a.id,a]))
        const hit=visible.get(target)
        if (!hit || hit.hp<=0) {prev=undefined;continue}
        pos=hit
      }
      const key=target==null ? pos.x+','+pos.y : 'u'+target
      let to=marks.get(key)
      if (!to) {
        to={key,style,x:pos.x,y:pos.y,follow:target}
        marks.set(key,to)
      }
      if (prev && prev.key!==key) {
        const id=style+':'+prev.key+'>'+key
        // The return leg of an open patrol retraces its outward legs.
        // Only draw one set of chevrons on an overlapping segment.
        if (!lines.has(id) && !(style==='patrol' && lines.has(style+':'+key+'>'+prev.key))) {
          const link={from:prev,to:to.style===style?to:{...to,style},sharedStart:false}
          lines.set(id,link)
          if (prev.follow===e.id) {
            const group=starts.get(key)
            if (group) group.push(link)
            else starts.set(key,[link])
          }
        }
      }
      prev=to
    }
  }
  for (const group of starts.values()) {
    if (group.length>1) for (const line of group) line.sharedStart=true
  }
  return {points:[...marks.values()],links:[...lines.values()]}
}

// HUD and stage may run several times on the same detached simulation frame.
const layouts=new WeakMap<Frame,{ids:number[],plan:WaypointPlan}>()
export function orderWaypoints(frame:Frame,selection:readonly Entity[]):WaypointPlan {
  const cached=layouts.get(frame)
  if (cached && cached.ids.length===selection.length && selection.every((e,i)=>e.id===cached.ids[i])) return cached.plan
  const plan=collectWaypoints(frame,selection)
  layouts.set(frame,{ids:selection.map(e=>e.id),plan})
  return plan
}
