import {loadMarine} from './source.mjs'
import {RifleFlashes} from './flash.mjs'
import {getGraphicsQualityProfile} from '../../quality.ts'

import {MarineView} from './view.mjs'
export {MARINE_SCALE} from './view.mjs'

export class MarineFactory {
  flashes=new RifleFlashes()
  loadedLowLod=null
  async load(lowLod = getGraphicsQualityProfile().marineLowLod){
    const wantLow=Boolean(lowLod)
    if(!this.asset){
      this.loadedLowLod=wantLow
      this.asset=await loadMarine(wantLow)
    }
  }
  create(kind,team){
    if(kind!=='marine'||!this.asset)throw Error('Missing marine field asset')
    return new MarineView(this.asset,this.flashes,team)
  }
  dispose(){
    this.asset?.dispose()
    this.asset=null
    this.loadedLowLod=null
    this.flashes.dispose()
  }
}
