import * as T from 'three'
export const MARINE_SCALE=14
const {smoothstep,clamp}=T.MathUtils

// The only time input is interpolated match time. Sampling all motions on one
// rig keeps the shield, transparent lens and muzzle locked through blends.
export class MarineView {
  root=new T.Group()
  local=new T.Group()
  contactDecal=false
  lastShot=-Infinity
  stride=0
  walking=0
  constructor(asset,flashes,team){
    const {suit,visor}=asset.palette(team)
    this.root.name='marine.08'
    this.root.add(this.local)
    this.local.scale.setScalar(MARINE_SCALE)
    this.rig=asset.rig.clone()
    const joints=[]
    this.rig.traverse(node=>joints.push(node))
    this.body=new T.SkinnedMesh(asset.geometry,suit)
    this.body.bindMode=T.DetachedBindMode
    this.body.bind(new T.Skeleton(joints,joints.map(()=>new T.Matrix4())),new T.Matrix4())
    this.body.boundingSphere=new T.Sphere(new T.Vector3(0,1,0),2.55)
    this.body.castShadow=this.body.receiveShadow=true
    this.helmet=this.rig.getObjectByName('Helmet')
    this.socket=this.rig.getObjectByName('Muzzle')
    this.lens=new T.Mesh(asset.glass,visor)
    this.mount=new T.Group()
    this.mount.matrixAutoUpdate=this.lens.matrixAutoUpdate=false
    this.local.add(this.body,this.lens,this.mount)
    this.flash=flashes.create(this.mount)
    this.mixer=new T.AnimationMixer(this.rig)
    this.actions={}
    for(const clip of asset.clips){
      const action=this.mixer.clipAction(clip)
      action.clampWhenFinished=true
      this.actions[clip.name]=action.setLoop(T.LoopOnce,1).play()
    }
    this.sample(0,0,0)
  }
  sample(idle,attack,age){
    const {Idle,Walk,Basic,Fall}=this.actions
    Idle.time=idle%Idle.getClip().duration
    Walk.time=this.stride*Walk.getClip().duration
    Basic.time=clamp(age,0,Basic.getClip().duration)
    Idle.setEffectiveWeight((1-attack)*(1-this.walking))
    Walk.setEffectiveWeight((1-attack)*this.walking)
    Basic.setEffectiveWeight(attack)
    Fall.setEffectiveWeight(0)
    this.apply()
  }
  apply(){
    this.mixer.update(0)
    this.rig.updateMatrixWorld(true)
    this.lens.matrix.copy(this.helmet.matrixWorld)
    this.mount.matrix.copy(this.socket.matrixWorld)
    this.lens.matrixWorldNeedsUpdate=this.mount.matrixWorldNeedsUpdate=true
  }
  fire(time){this.lastShot=time}
  update(e,time){
    const dt=clamp(time-(this.previous??time),0,.15)
    this.previous=time
    const distance=this.x===undefined?0:Math.hypot(e.x-this.x,e.y-this.z)
    this.x=e.x;this.z=e.y
    if(e.moving){
      this.stride=(this.stride+distance/43)%1
      this.lastShot=-Infinity
    }
    this.walking+=clamp((e.moving?1:0)-this.walking,-dt*8,dt*8)
    const atkRate=e.attackRate??(e.stimmed?1.5:1)
    const age=Math.max(0,(time-this.lastShot)*atkRate)
    // Stay shouldered between consecutive bursts. Only release the stance
    // after a full interval with no further command to fire.
    const attack=this.raised?smoothstep(1.12-age,0,.24):
      smoothstep(age,0,.045)*(1-smoothstep(age,.88,1.12))
    this.raised=attack===1
    this.sample(time+e.id*.319,attack,age)
    this.flash.update(age,e.id)
  }
  fall(event){
    this.flash.update(Infinity,event.subject.id)
    const {Fall,...base}=this.actions
    const weights=Object.values(base).map(action=>[action,action.getEffectiveWeight()])
    return {
      skin:this.local,scale:MARINE_SCALE,impact:.77,
      origin:new T.Vector3(0,1.55,.08),contact:new T.Vector3(0,.035,-.84),
      update:age=>{
        const blend=smoothstep(age,0,.18)
        for(const [action,initial] of weights)action.setEffectiveWeight(initial*(1-blend))
        Fall.time=Math.min(age,Fall.getClip().duration)
        Fall.setEffectiveWeight(blend)
        this.apply()
      }
    }
  }
  dispose(){
    this.flash.dispose()
    this.mixer.stopAllAction()
    this.mixer.uncacheRoot(this.rig)
    this.body.skeleton.dispose()
    this.root.removeFromParent()
    this.root.clear()
  }
}

