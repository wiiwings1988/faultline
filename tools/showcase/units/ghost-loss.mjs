import {MathUtils} from 'three'
import {Remains} from '../../../src/presentation/effects/remains.mjs'
import {DeathSurface} from '../../../src/presentation/models/firebat/death-surface.mjs'
import {GhostFall} from '../../../src/presentation/models/ghost/fall.mjs'

const {smoothstep}=MathUtils
const speedFor=type=>type==='silentkill'?1.14:type==='squish'?1.7:1
export const impactTime=(clip,type)=>type==='blast'?.18:clip.impact/speedFor(type)

// A standing casualty on the turntable. Re-evaluate the complete body for
// every sample so a backwards scrub can also pick the released rifle back up.
export class GhostLoss {
  constructor(view,clip){
    this.view=view
    this.clip=clip
  }
  reset(){
    this.finish?.dispose()
    this.finish=this.blast=this.type=undefined
    this.view.local.scale.y=1
  }
  begin(type,effects){
    this.reset()
    const {view}=this
    this.type=type
    this.fx=effects
    if(type==='blast'){
      // Detachment needs individual trajectories, not a connected body clip.
      view.pose('Stand',0)
      view.sync()
      this.blast=new GhostFall(view,{subject:{id:view.id}},'explode')
    }
    if(effects){
      const surface=(type==='disintegrate'||type==='eat')?new DeathSurface(type,view.id):undefined
      this.finish=new Remains(view.local,type==='fire',surface)
    }
  }
  sample(t,type,effects){
    if(this.type!==type||this.fx!==effects)this.begin(type,effects)
    const {view,clip}=this
    if(this.blast){
      this.blast.update(t)
    }else{
      const age=t*speedFor(type)
      view.pose(clip.name,Math.min(1,age/clip.duration))
      if(type==='electrocute'){
        const shake=Math.sin(t*58)*smoothstep(t,0,.04)*(1-smoothstep(t,.21,clip.impact))
        if(age<clip.release)view.rotateUpper(.069*shake*(1-smoothstep(age,clip.release*.6,clip.release)))
        view.head.rotateX(.11*shake)
      }else if(type==='squish'){
        // Keep the ground plane fixed as the shell compresses.
        view.local.scale.y=1-.58*smoothstep(age,clip.hipImpact,clip.impact+.16)
      }else if(type==='eviscerate'){
        const slide=smoothstep(age,.12,clip.impact+.14)
        for(const b of view.joints){
          if(!b.name.startsWith('C'))continue
          b.position.x+=slide*.22
          b.position.z+=slide*.36
        }
      }
      view.sync()
    }
    this.finish?.update(t,1-smoothstep(t,2.65,3.46))
  }
}
