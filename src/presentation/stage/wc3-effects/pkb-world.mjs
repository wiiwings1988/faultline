// PLACEHOLDER_WC3. Only authored DOO placements on the current Warcraft
// map. Static decorations use their idle gate and never a scripted Death.
import {Vector3} from 'three'
const at=new Vector3(),dir=new Vector3()
const empty=[]
const cell=512,cellKey=(i,j)=>j*65536+i

export class PkbWorld {
  bins=new Map()
  markers=[]
  reset(){
    for(const rows of this.bins.values())for(const row of rows)row.p.pkbOwned=false
    this.bins.clear()
    this.markers.length=0
    this.select=this.seq=this.planned=undefined
  }
  setMap(map,heightAt){
    this.reset()
    this.map=map
    this.heightAt=heightAt
  }
  plan(bindings){
    if(!this.map || !bindings || this.planned===this.map)return empty
    this.planned=this.map
    const needed=new Set()
    for(const [id,p] of this.map.props.entries()){
      const key='prop-'+p.kindId+'_'+p.variant
      if(!bindings.effects[key])continue
      const index=cellKey(Math.floor(p.x/cell),Math.floor(p.y/cell))
      if(!this.bins.has(index))this.bins.set(index,[])
      this.bins.get(index).push({id,p,key})
      needed.add(key)
    }
    return needed
  }
  feedback(view,ping,time){
    if(!view.frame.playerRace?.startsWith('wc_'))return
    // SelectionMarker and AttackMarker are separate from the universal
    // TargetPointConfirm/TargetUnitConfirm and from persistent unit rings.
    if(this.select!==view.selectSeq){
      this.select=view.selectSeq
      const target=view.selection.length===1?view.selection[0]:null
      if(target && target.team!==view.frame.viewerTeam && target.team!=null)
        this.markers.push({key:'selectionmarker',id:target.id,born:time})
    }
    for(const click of ping?.orderClicks??[]){
      if(click.seq<=(this.seq??-1))continue
      this.seq=click.seq
      if(click.kind==='attack' && click.targetId!=null)
        this.markers.push({key:'attackmarker',id:click.targetId,born:time})
    }
    if(this.markers.length>8)this.markers.splice(0,this.markers.length-8)
  }
  paint(player){
    if(!player.actors)return
    let write=0
    for(const mark of this.markers){
      const age=player.time-mark.born,a=player.actors.get(mark.id)
      if(age<0 || age>=.967 || !a?.base?.visible || a.e?.hp<=0 || a.e?.hidden)continue
      this.markers[write++]=mark
      at.copy(a.base.position)
      if(mark.key==='selectionmarker')at.y+=a.body?.bounds?.maxY??30
      player.render(mark.key,at,null,age,.967,1,mark.id+'@'+mark.born)
    }
    this.markers.length=write
    const b=player.bounds
    if(!b || !this.bins.size)return
    const x0=b.x-180,x1=b.x+b.w+180,z0=b.y-180,z1=b.y+b.h+300
    const limit=player.limit
    player.limit=Math.min(limit,120)
    // Reserve the GPU budget for units, commands and casts before props.
    const end=Math.min(player.batch.capacity,player.batch.count+3600)
    for(let z=Math.floor(z0/cell);z<=Math.floor(z1/cell);z++){
      for(let x=Math.floor(x0/cell);x<=Math.floor(x1/cell);x++){
        const rows=this.bins.get(cellKey(x,z))
        if(!rows)continue
        for(const {p,key,id} of rows){
          if(p.x<x0 || p.x>x1 || p.y<z0 || p.y>z1)continue
          if(player.batch.count>=end || !player.ready(key)){p.pkbOwned=false;continue}
          // DOO zero is east. MDX +X is Three +Z for actor models.
          dir.set(Math.cos(p.angle),0,-Math.sin(p.angle))
          at.set(p.x,this.heightAt(p.x,p.y),p.y)
          p.pkbOwned=player.render(key,at,dir,player.time,Infinity,p.scaleZ,id)
        }
      }
    }
    player.limit=limit
  }
}
