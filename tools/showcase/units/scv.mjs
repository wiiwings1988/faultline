import {ScvAsset} from '../../../src/presentation/models/scv/asset.mjs'
import {ScvView} from '../../../src/presentation/models/scv/view.mjs'
import {units} from '../catalog.mjs'

// Both LODs share the field's tool sockets, track motion and cargo binding.
// Supply absolute time so a paused unit can switch team or LOD in place.
export class ScvStage {
  constructor(gltf){this.asset=new ScvAsset(gltf)}
  create(team){
    const view=new ScvView(this.asset,team,true)
    return {
      root:view.root,
      sample(index,seconds,_effects,distance){
        const {action,payload}=units.scv.clips[index]
        view.sample(action,seconds,payload,distance)
      },
      dispose(){view.dispose()}
    }
  }
  dispose(){this.asset.dispose()}
}
