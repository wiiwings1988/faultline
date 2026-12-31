import {colorForTeam,isEnemyOfViewer} from '../../../domain/shared.ts'
import {displayColorForTeam} from '../../team-palette.ts'
import {GroundHalo,bakeGlow,markerRadius} from './halo.mjs'
import {HeroRim} from './rim.mjs'
import {heroSignature, tiers} from './signatures.mjs'

// Ownership is independent of the viewer-relative friend/foe palette.
function ownerColor(frame,team){
  let explicit
  if(frame.players){
    for(const player of frame.players)if(player.team===team && player.color){explicit=player.color;break}
  }
  return displayColorForTeam(team, explicit ?? colorForTeam(team))
}

// The Observer owns visibility, identity and detection. Do not infer an
// unobserved hero from a roster, a projectile or an actor retained for death.
export class HeroRecognition {
  constructor(scene){
    this.scene=scene
    this.live=new Map()
    this.glowMap=null
    this.override=null
  }
  tierFor(selected){
    return tiers[this.override ?? (selected?3:2)]
  }
  // Resolved before fitting the ordinary selection mesh to terrain.
  ringRadius(e,selected){
    const form=e.heroView
    if(this.override===0 || !form?.level || form.polymorph || e.ugcModel || e.flying || e.burrowed)return
    const profile=heroSignature(e.kind,form)
    if(profile)return markerRadius(profile.radius,this.tierFor(selected))
  }
  update(actors,frame,selected,heightAt,coverAt){
    if(this.override===0)return
    const view=actors.fxBounds
    for(const item of this.live.values())item.present=false
    for(const a of actors){
      const e=a.e, form=e.heroView
      if(!form?.level || e.hp<=0 || e.hidden || e.ugcModel || form.polymorph ||
          !a.base.visible || !a.body.root.visible)continue
      const profile=heroSignature(e.kind,form)
      if(!profile)continue
      const hostile=isEnemyOfViewer(e.team,frame)
      if(hostile && (e.cloaked||e.burrowed) && !e.detected)continue
      const tier=this.tierFor(selected.has(e.id))
      const {style}=profile
      let item=this.live.get(e.id)
      if(item && (item.actor!==a || item.style!==style)){
        this.release(e.id,item)
        item=null
      }
      if(!item){
        this.glowMap??=bakeGlow()
        item={actor:a,style,tier,halo:new GroundHalo(a.base,this.glowMap),rim:new HeroRim(this.scene,style,tier)}
        this.live.set(e.id,item)
      }
      if(tier!==item.tier){
        item.tier=tier
        item.rim.setTier(tier)
      }
      item.present=true
      item.hostile=hostile
      if(a.insignia)a.insignia.mesh.visible=false
      const nearby=!view || (e.x>=view.x-280 && e.x<=view.x+view.w+280 &&
        e.y>=view.y-260 && e.y<=view.y+view.h+520)
      item.halo.update(a,profile.radius,tier,ownerColor(frame,e.team),heightAt,coverAt)
      item.rim.update(a.body.root,nearby && !e.cloaked && !e.burrowed)
    }
    for(const [id,item] of this.live)if(!item.present)this.release(id,item)
  }
  syncPose(){
    for(const item of this.live.values())item.rim.syncPose()
  }
  release(id,item){
    item.halo.dispose()
    item.rim.dispose()
    this.live.delete(id)
  }
  clear(){
    for(const [id,item] of this.live)this.release(id,item)
  }
  dispose(){
    this.clear()
    this.glowMap?.dispose()
    this.glowMap=null
  }
}
