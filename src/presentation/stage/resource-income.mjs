import {HZ,viewerTeamOf} from '../../domain/shared.ts'

// PLACEHOLDER_WC3. UI/MiscData GoldText and LumberText. A two-second
// lifetime with the first second opaque. Coordinates stay at the handoff.
const colors={gold:'#ffdc00',lumber:'#00c850'}
const lifetime=2,fadeStart=1,velocity=.03

export class ResourceIncome {
  active=[]
  lastTick=-1
  accept(frame) {
    const team=viewerTeamOf(frame)
    if (!frame.tick || frame.tick<this.lastTick || team!==this.team || frame.rules!=='warcraft') {
      this.active.length=0
      this.lastTick=-1
      this.team=team
    }
    if (frame.rules!=='warcraft' || this.lastTick===frame.tick) return
    for (const f of frame.fx) {
      if (f.type!=='delivery' || f.team!==team || !(f.amount>0) || !colors[f.resource]) continue
      const tick=f.tick ?? frame.tick
      if (tick<=this.lastTick) continue
      this.active.push({x:f.x,y:f.y,born:tick/HZ,text:'+'+f.amount,color:colors[f.resource]})
    }
    this.lastTick=frame.tick
    if (this.active.length>96) this.active.splice(0,this.active.length-96)
  }

  layout(camera,time) {
    const {width,height,left,top}=camera.rect
    let n=0,visible=0
    for (const tag of this.active) {
      const age=time-tag.born
      if (age>=lifetime) continue
      this.active[n++]=tag
      const at=camera.project(tag.x,tag.y,100*.375)
      tag.left=at.x-(left??0)
      tag.top=at.y-(top??0)-velocity*height*Math.max(0,age)
      tag.visible=age>=0 && tag.left>-32 && tag.left<width+32 && tag.top>-16 && tag.top<height+16
      if (tag.visible) {
        tag.opacity=Math.min(1,(lifetime-age)/(lifetime-fadeStart))
        visible++
      }
    }
    this.active.length=n
    return visible
  }

  paint(g,sx,sy) {
    g.save()
    g.textAlign='center'
    g.textBaseline='middle'
    g.font='bold '+Math.round(15*sy)+'px Georgia,serif'
    g.lineJoin='round'
    g.lineWidth=2*sx
    g.strokeStyle='rgba(10,15,7,.90)'
    for (const tag of this.active) {
      if (!tag.visible) continue
      g.globalAlpha=tag.opacity
      g.fillStyle=tag.color
      g.strokeText(tag.text,tag.left*sx,tag.top*sy)
      g.fillText(tag.text,tag.left*sx,tag.top*sy)
    }
    g.restore()
  }
}
