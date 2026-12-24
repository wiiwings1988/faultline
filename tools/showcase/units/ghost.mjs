import {AnimationClip,Group,MathUtils} from 'three'
import {GhostAsset,GhostView} from '../../../src/presentation/models/ghost/view.mjs'
import {RifleFlashes} from '../../../src/presentation/models/marine/flash.mjs'
import {GhostLoss,impactTime} from './ghost-loss.mjs'
import {collapse} from '../../../src/presentation/models/ghost/takes.mjs'
import {ghostRun,ghostLong,ghostSequence,ghostMatchStride,standingShot,units} from '../catalog.mjs'

// Cruise at the same rate as the dedicated match preview. The two ramps
// contribute half their duration each to distance travelled.
const {ramp,strides}=ghostSequence
const cruiseEnd=strides*ghostMatchStride, stop=cruiseEnd+ramp
const deploy=stop+standingShot.duration, prone=deploy+1.5, pack=prone+3, idle=pack+1
const {smoothstep}=MathUtils
function rampTime(t){
  // Integral of smoothstep: both speed and acceleration reach zero at rest.
  const u=t/ramp
  return ramp*u*u*u*(1-u*.5)
}
function runCycles(t){
  if(t<=0)return 0
  if(t<ramp)return rampTime(t)/ghostMatchStride
  if(t<cruiseEnd)return (t-ramp*.5)/ghostMatchStride
  if(t<stop)return strides-rampTime(stop-t)/ghostMatchStride
  return strides
}

function preview(view,key,t){
  if(key==='deploy')view.pose('Deploy',t/1.5)
  else if(key==='pack')view.pose('Pack',t)
  else if(key==='prone'){
    const turn=smoothstep(t,.87,1.4)-smoothstep(t,2.15,2.8)
    const base=-.37*turn
    view.prone(t,base+.095*Math.sin(t*3.6),base,Math.sin(turn*Math.PI)**2,
      1-smoothstep(Math.abs(t-1.5),0,.25))
  }else view.pose('Stand',(t*.5)%1)
  view.sync()
}

// Resolve each pose from time alone. In particular a backwards scrub across
// a cut cannot inherit a hand release, prone pivot or stance from the last frame.
function sequence(view,t,duration){
  if(t<stop){
    const weight=smoothstep(t,0,ramp)*smoothstep(stop-t,0,ramp)
    if(weight<1)view.pose('Stand',0)
    // The left boot is forward in the resting pose. Lead with that foot
    // during acceleration and land on the same side before settling.
    view.pose(ghostLong.name,(runCycles(t)+.5)%1,weight)
  }else if(t<deploy){
    view.pose(standingShot.name,(t-stop)/standingShot.duration)
  }else if(t<prone){
    view.pose('Deploy',(t-deploy)/(prone-deploy))
    if(t<deploy+.24)view.pose('Stand',0,1-smoothstep(t,deploy,deploy+.24))
  }else if(t<pack){
    preview(view,'prone',t-prone)
    if(t<prone+.14)view.pose('Deploy',1,1-smoothstep(t,prone,prone+.14))
    else if(t>pack-.18)view.pose('Pack',0,smoothstep(t,pack-.18,pack))
    else return
  }else if(t<idle){
    view.pose('Pack',(t-pack)/(idle-pack))
  }else{
    view.pose('Stand',1-(duration-t)/2)
    if(t<idle+.18)view.pose('Pack',1,1-smoothstep(t,idle,idle+.18))
  }
  view.sync()
}

// The field view owns the rig, poses, effects and withdrawal of each actor.
// Use a separate formation parent so scrubbing an animation cannot move its slot.
export class GhostStage {
  flashes=new RifleFlashes()
  constructor(gltf){
    // Only the old short-step comparison is exclusive to this page.
    this.asset=new GhostAsset({...gltf,animations:[...gltf.animations,AnimationClip.parse(ghostRun)]})
    this.triangleDelta=this.asset.triangleDelta
  }
  impact({clip,death}){
    if(units.ghost.clips[clip].key==='death')return impactTime(collapse,death)
  }
  travel(index,phase){
    const {key,duration,stride}=units.ghost.clips[index]
    if(stride)return phase*stride
    if(key!=='cycle')return 0
    const laps=Math.floor(phase)
    return (laps*strides+runCycles((phase-laps)*duration))*ghostLong.metres
  }
  create(team,index){
    const root=new Group(),mount=new Group()
    const view=new GhostView(this.asset,team,1,index+1)
    const loss=new GhostLoss(view,collapse)
    // Detached skin matrices are in model space, so the socket needs one
    // formation transform, supplied here by the common parent.
    mount.matrixAutoUpdate=false
    const flash=this.flashes.create(mount,[0])
    root.add(view.root,mount)
    return {
      root,
      sample(clip,seconds,effects,death){
        const {key,duration,action,stride}=units.ghost.clips[clip]
        if(loss.type&&key!=='death')loss.reset()
        if(stride){
          view.pose(action,(seconds/duration)%1)
          view.sync()
        }else if(key==='attack'){
          view.pose(standingShot.name,seconds/duration)
          view.sync()
        }else if(key==='death')loss.sample(seconds,death,effects)
        else if(key==='cycle')sequence(view,seconds,duration)
        else preview(view,key,seconds)
        let flow=0,phase=0
        if(stride){
          phase=seconds/duration
          flow=(stride/duration)/(ghostLong.metres/ghostMatchStride)
        }else if(key==='cycle'&&seconds<stop){
          phase=runCycles(seconds)+.5
          flow=smoothstep(seconds,0,ramp)*smoothstep(stop-seconds,0,ramp)
        }
        view.cape.sample(key==='death'?'death-'+death:key,seconds,duration,phase,flow)
        let age=Infinity
        if(effects){
          if(key==='attack')age=seconds-standingShot.shot
          else if(key==='prone')age=seconds-1.5
          else if(key==='cycle')age=seconds-(seconds<prone?stop+standingShot.shot:prone+1.5)
        }
        if(age>=-.015&&age<.36){
          mount.matrix.copy(view.muzzle.matrixWorld)
          mount.matrixWorldNeedsUpdate=true
        }
        flash.update(age,index+1)
      },
      dispose(){
        loss.reset()
        flash.dispose()
        view.dispose()
        root.removeFromParent()
      }
    }
  }
  dispose(){this.flashes.dispose();this.asset.dispose()}
}
