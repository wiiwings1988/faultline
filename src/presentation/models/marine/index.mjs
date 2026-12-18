import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import bytes from '../../../../assets/units/marine/08/Marine-08-Low.glb'
import {MarineAsset} from './asset.mjs'
import {RifleFlashes} from './flash.mjs'

import {MarineView} from './view.mjs'
export {MARINE_SCALE} from './view.mjs'

export class MarineFactory {
  flashes=new RifleFlashes()
  async load(){
    if(!this.asset)this.asset=new MarineAsset(await new GLTFLoader().parseAsync(bytes.buffer,''))
  }
  create(kind,team){
    if(kind!=='marine'||!this.asset)throw Error('Missing marine field asset')
    return new MarineView(this.asset,this.flashes,team)
  }
  dispose(){
    this.asset?.dispose()
    this.flashes.dispose()
  }
}
