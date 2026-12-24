import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {ScvAsset} from './asset.mjs'
import {ScvView} from './view.mjs'

export class ScvFactory {
  async load(){
    if(!this.asset){
      const {default:bytes}=await import('../packs/scv-01-low-glb.ts')
      const ab=bytes.byteOffset===0&&bytes.byteLength===bytes.buffer.byteLength?bytes.buffer:bytes.slice().buffer
      const gltf=await new GLTFLoader().parseAsync(ab,'')
      this.asset=new ScvAsset(gltf)
    }
  }
  create(team){return new ScvView(this.asset,team)}
  dispose(){this.asset?.dispose();this.asset=null}
}
