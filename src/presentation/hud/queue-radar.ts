import {HZ,type Entity,type Frame,type Sc2Race} from '../../domain/shared.ts'
import {orderWaypoints,type WaypointPlan} from '../order-waypoints.ts'
import {wcWaypointMinimap as wc,scWaypointMinimap as sc,type Channel} from '../order-waypoint-assets.ts'

function read(channel:Channel,t:number) {
  for(let i=1;i<channel.length;i++){
    const a=channel[i-1],b=channel[i]
    if(t>b[0])continue
    const u=(t-a[0])/(b[0]-a[0]),v=1-u
    return v*v*v*a[1]+3*v*v*u*a[3]+3*v*u*u*b[2]+u*u*u*b[1]
  }
  return channel[channel.length-1][1]
}

// Draw over the cached fog only, never into its exploration history.
export class QueueRadar {
  private born=new Map<string,number>()
  private tiles=new Map<string,HTMLCanvasElement>()
  private flags?:HTMLImageElement
  constructor() {
    if (wc) {
      this.flags=new Image()
      this.flags.src=wc.url
    }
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

  reset() {this.born.clear()}

  draw(ctx:CanvasRenderingContext2D,frame:Frame,selection:Entity[],race:Sc2Race,w:number,h:number) {
    const plan=orderWaypoints(frame,selection)
    if(!plan.points.length){this.reset();return}
    ctx.save()
    if (race.startsWith('wc_')) this.warcraft(ctx,plan,frame.tick/HZ,w,h)
    else this.starcraft(ctx,plan,frame.tick/HZ,w)
    ctx.restore()
  }

  private warcraft(ctx:CanvasRenderingContext2D,plan:WaypointPlan,time:number,w:number,h:number) {
    if(!wc || !this.flags?.naturalWidth)return
    const next=new Map<string,number>()
    const span=Math.min(w,h),pixel=w/ctx.canvas.width
    ctx.globalCompositeOperation='lighter'
    for(const p of plan.points){
      const start=Math.min(time,this.born.get(p.key)??time)
      next.set(p.key,start)
      const age=time-start
      const size=Math.max(9*pixel,span*wc.core.width)
      ctx.globalAlpha=1
      ctx.drawImage(this.flags,...wc.core.rect,p.x-size/2,p.y-size/2,size,size)
      if(age<wc.duration) {
        const outer=Math.max(12*pixel,wc.echo.width*span)*read(wc.echo.scale,age)
        ctx.globalAlpha=Math.min(1,Math.max(0,read(wc.echo.alpha,age)))
        ctx.drawImage(this.flags,...wc.echo.rect,p.x-outer/2,p.y-outer/2,outer,outer)
      }
    }
    this.born=next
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
