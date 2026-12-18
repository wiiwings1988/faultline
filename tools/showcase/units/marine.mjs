import {MarineView} from '../../../src/presentation/models/marine/view.mjs'
import {MarineAsset} from '../../../src/presentation/models/marine/asset.mjs'
import {RifleFlashes} from '../../../src/presentation/models/marine/flash.mjs'

export class MarineStage {
  flashes=new RifleFlashes()
  constructor(gltf){this.asset=new MarineAsset(gltf)}
  create(team,index){
    const view=new MarineView(this.asset,this.flashes,team)
    view.local.scale.setScalar(1)
    const {Idle,Walk,Basic,Fall}=view.actions
    const tracks=[Idle,Walk,Basic,Fall]
    return {
      root:view.root,rig:view.rig,
      addPreview(build){
        const clip=build(Walk.getClip())
        const action=view.mixer.clipAction(clip).setEffectiveWeight(0).play()
        return tracks.push(action)-1
      },
      sample(clip,t,effects){
        for(const [i,track] of tracks.entries()){
          track.setEffectiveWeight(Number(i===clip))
          track.time=i===clip?t:0
        }
        view.apply()
        view.flash.update(clip===2&&effects?t:Infinity,index+1)
      },
      dispose(){view.dispose()}
    }
  }
  dispose(){this.flashes.dispose();this.asset.dispose()}
}
