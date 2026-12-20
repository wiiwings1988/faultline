import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import bytes from '../../../../assets/units/sc2_scv/01/SCV-01-Low.glb'
import {ScvAsset} from './asset.mjs'
import {ScvView} from './view.mjs'

export class ScvFactory {
  async load(){
    if(!this.asset){
      const gltf=await new GLTFLoader().parseAsync(bytes.buffer,'')
      this.asset=new ScvAsset(gltf)
    }
  }
  create(team){return new ScvView(this.asset,team)}
  dispose(){this.asset?.dispose();this.asset=null}
}
