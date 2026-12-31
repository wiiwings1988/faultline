import {HZ,type Entity,type Frame,type Sc2Race} from '../../domain/shared.ts'
import {orderWaypoints,type WaypointPlan} from '../order-waypoints.ts'
import {scWaypointMinimap as sc} from '../order-waypoint-assets.ts'

// Draw over the cached fog only, never into its exploration history.
export class QueueRadar {
  private tiles=new Map<string,HTMLCanvasElement>()
  constructor() {
    if (sc) {
      const colors=sc.colors
      const img=new Image()
      img.onload=()=>{
        for(const [kind,[a,r,g,b]] of Object.entries(colors)){
          const c=document.createElement('canvas')
          c.width=img.width;c.height=img.height
          const ctx=c.getContext('2d')!
          ctx.drawImage(img,0,0)
          ctx.globalCompositeOperation='source-in'
          ctx.fillStyle='rgba('+[r,g,b,a/255].join(',')+')'
          ctx.fillRect(0,0,c.width,c.height)
          this.tiles.set(kind,c)
        }
      }
      img.src=sc.url
    }
  }

  reset() {}

  draw(ctx:CanvasRenderingContext2D,frame:Frame,selection:Entity[],_race:Sc2Race,w:number,_h:number) {
    const plan=orderWaypoints(frame,selection)
    if(!plan.points.length){this.reset();return}
    ctx.save()
    this.starcraft(ctx,plan,frame.tick/HZ,w)
    ctx.restore()
  }

  private starcraft(ctx:CanvasRenderingContext2D,plan:WaypointPlan,time:number,w:number) {
    if(!sc)return
    const scale=w/ctx.canvas.width
    const width=sc.width*scale,length=sc.length*scale
    for(const link of plan.links){
      const {from,to}=link
      const tile=this.tiles.get(to.style)
      if(!tile)continue
      const dx=to.x-from.x,dy=to.y-from.y,d=Math.hypot(dx,dy)
      if(d<scale)continue
      ctx.save()
      ctx.translate(from.x,from.y)
      ctx.rotate(Math.atan2(-dx,dy))
      ctx.globalAlpha=link.sharedStart ? sc.fade : 1
      ctx.beginPath()
      ctx.rect(-width/2,0,width,d)
      ctx.clip()
      for(let y=((time%1)-1)*length;y<d;y+=length)ctx.drawImage(tile,-width/2,y,width,length)
      ctx.restore()
    }
    for (const p of plan.points) {
      const [,r,g,b]=sc.colors[p.style]
      ctx.strokeStyle='rgb('+[r,g,b].join(',')+')'
      ctx.lineWidth=2*scale
      ctx.beginPath()
      ctx.arc(p.x,p.y,4*scale,0,Math.PI*2)
      ctx.stroke()
    }
  }
}
