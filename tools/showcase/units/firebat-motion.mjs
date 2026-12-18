// Same live retargeter as the field, plus single-frame geometry switching.
import {DetachedBindMode,Matrix4,Skeleton,SkinnedMesh,Sphere,Vector3} from 'three'
import {FirebatPose} from '../../../src/presentation/models/firebat/retarget.mjs'
import {FirebatForefeet} from '../../../src/presentation/models/firebat/forefoot.mjs'

export class FirebatMotion {
  constructor(asset,input){
    this.asset=asset
    this.rig=asset.rig.clone()
    const bones=[]
    this.rig.traverse(b=>{if(b!==this.rig)bones.push(b)})
    this.root=new SkinnedMesh(asset.geometry,asset.material(0x1265ff))
    this.root.bindMode=DetachedBindMode
    this.originalSkin=new Skeleton(bones,bones.map(()=>new Matrix4()))
    this.root.bind(this.originalSkin,new Matrix4())
    this.root.boundingSphere=new Sphere(new Vector3(0,1.6,.3),3.2)
    this.root.castShadow=this.root.receiveShadow=true
    this.pose=new FirebatPose(this.rig,asset.geometry,bones,input)
    this.legs=this.pose.legs
    this.source=this.pose.source
  }
  sample(clip,seconds,toe=false){
    this.source.sample(clip,seconds)
    this.pose.apply()
    // Keep the rigid baseline accessible, including the original vertex
    // stream and bone order. The 07 on the left shares only that baseline.
    const flex=toe&&clip===1
    if(flex&&!this.feet)this.feet=new FirebatForefeet(this.asset.geometry,this.originalSkin)
    this.root.geometry=flex?this.feet.geometry:this.asset.geometry
    this.root.skeleton=flex?this.feet.skin:this.originalSkin
    if(this.feet&&(flex||this.toeInfo))this.feet.update(flex)
    this.toeInfo=flex?this.feet.info:null
  }
  dispose(){
    this.pose.dispose()
    this.feet?.dispose()
    this.originalSkin.dispose()
    this.root.removeFromParent()
  }
}
