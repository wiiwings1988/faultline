import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import bytes from '../../../../assets/units/sc2_reaper/01/Reaper-01M-Field.glb'
import {ReaperAsset} from './asset.mjs'
import {ReaperView} from './view.mjs'
import {ReaperAirRig} from './air-rig.mjs'

export class ReaperFactory {
  variant='enhanced'
  air=new ReaperAirRig(()=>this.asset)
  constructor(volume,surfaceHeightAt){
    this.volume=volume
    this.surfaceHeightAt=surfaceHeightAt
  }
  async load(){
    if(!this.asset)this.asset=new ReaperAsset(await new GLTFLoader().parseAsync(bytes.buffer,''))
    await this.air.load()
  }
  create(team){return new ReaperView(this.asset,team,this)}
  dispose(){this.air.dispose();this.asset?.dispose();this.asset=null}
}
