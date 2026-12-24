import {MathUtils} from 'three'
import {Remains} from '../../../src/presentation/effects/remains.mjs'
import {GhostFall} from '../../../src/presentation/models/ghost/fall.mjs'

export {impactTime} from '../../../src/presentation/models/ghost/fall.mjs'

// The turntable always starts on Stand(0); unlike a field casualty it has no
// previous live action. Use the field's motion, posture and surface routing.
export class GhostLoss {
  constructor(view,clip){
    this.view=view
    this.clip=clip
  }
  reset(){
    this.finish?.dispose()
    this.motion?.dispose()
    this.finish=this.motion=this.type=undefined
  }
  begin(type,effects){
    this.reset()
    const {view,clip}=this
    this.type=type
    this.fx=effects
    view.pose('Stand',0)
    view.sync()
    const event={subject:{id:view.id},deathType:type}
    this.motion=new GhostFall(view,event,'collapse',{preview:true,clip})
    if(effects)this.finish=new Remains(view.local,type==='fire',this.motion.surface)
  }
  sample(t,type,effects){
    if(this.type!==type||this.fx!==effects)this.begin(type,effects)
    this.motion.update(t)
    // Match Casualty's fade; the showcase is capped by its 3.5 s loop.
    const life=Math.min(this.motion.duration,3.45)
    this.finish?.update(t,1-MathUtils.smoothstep(t,life-.9,life))
  }
}
