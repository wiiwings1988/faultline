import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import bytes from '../../../../assets/units/marine/11/Marine-11-Field-Low.glb'
import {MarineAsset} from './asset.mjs'

export async function loadMarine(){
  return new MarineAsset(await new GLTFLoader().parseAsync(bytes.buffer,''))
}
