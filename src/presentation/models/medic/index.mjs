import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MedicAsset,MedicView} from './view.mjs'

export class MedicFactory {
  async load(){
    if(!this.asset){
      const {default:bytes}=await import('../packs/medic-01c-low-glb.ts')
      const ab=bytes.byteOffset===0&&bytes.byteLength===bytes.buffer.byteLength?bytes.buffer:bytes.slice().buffer
      this.asset=new MedicAsset(await new GLTFLoader().parseAsync(ab,''))
    }
  }
  create(team){return new MedicView(this.asset,team)}
  dispose(){this.asset?.dispose();this.asset=null}
}
