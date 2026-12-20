import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import bytes from '../../../../assets/units/medic/01/Medic-01C-Low.glb'
import {MedicAsset,MedicView} from './view.mjs'

export class MedicFactory {
  async load(){
    if(!this.asset)this.asset=new MedicAsset(await new GLTFLoader().parseAsync(bytes.buffer,''))
  }
  create(team){return new MedicView(this.asset,team)}
  dispose(){this.asset?.dispose();this.asset=null}
}
