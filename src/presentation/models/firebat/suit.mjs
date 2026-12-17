import { AnimationMixer, DetachedBindMode, Matrix4, Skeleton, SkinnedMesh, Sphere, Vector3 } from 'three'
import { FIREBAT } from '../../../units/firebat.ts'
import { March } from './march.mjs'

export class Suit {
  constructor(asset,tint) {
    this.rig = asset.rig.clone()
    const bones = []
    this.rig.traverse(o=>{if(o!==this.rig) bones.push(o)})
    this.mesh = new SkinnedMesh(asset.geometry,asset.material(tint))
    this.mesh.bindMode = DetachedBindMode
    this.mesh.bind(new Skeleton(bones,bones.map(()=>new Matrix4())),new Matrix4())
    this.mesh.boundingSphere = new Sphere(new Vector3(0,1.6,.3),2.55)
    this.mesh.castShadow = this.mesh.receiveShadow = true
    this.mixer = new AnimationMixer(this.rig)
    this.actions = new Map(asset.clips.map(clip=>[clip.name.toLowerCase(),this.mixer.clipAction(clip)]))
    this.march = new March(this.rig)
  }
  update(entity,t) {
    const {mode,timer} = entity.firebat
    this.march.restore()
    if(mode!==this.lastMode) {
      if(this.lastMode==='basic') this.releasePose=this.current.time
      this.lastMode=mode
      this.since=t
    }
    const age = Math.max(0,mode==='vent' ? FIREBAT.ventSeconds-timer : t-this.since)
    // Basic holds the left arm for its first .21 s. Sample just that motion
    // while firing, then play through the lowered pose once on release.
    const returning = mode==='idle' && this.current===this.actions.get('basic') && age<.2
    const action = this.actions.get(returning?'basic':mode)
    if(action!==this.current) {
      this.current?.stop()
      this.current = action.reset().play()
    }
    let sample=age
    if(mode==='basic') sample=.1*(1-Math.cos(9*age))
    else if(returning) sample=this.releasePose+(.62-this.releasePose)*age/.2
    else if(mode==='idle') sample=t+entity.id*.327
    this.mixer.setTime(sample)
    this.march.update(entity,t,age,returning)
    this.rig.updateMatrixWorld(true)
    return age
  }
  dispose() {
    this.mixer.stopAllAction()
    this.mixer.uncacheRoot(this.rig)
    this.mesh.skeleton.dispose()
  }
}
