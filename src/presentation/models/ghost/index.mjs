import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import bytes from '../../../../assets/units/sc2_ghost/01/Ghost-01A-Low.glb'
import {GhostAsset, GhostView} from './view.mjs'

export class GhostFactory {
  async load() {
    const file = bytes.byteOffset || bytes.byteLength !== bytes.buffer.byteLength ? bytes.slice().buffer : bytes.buffer
    this.asset = new GhostAsset(await new GLTFLoader().parseAsync(file, ''))
  }
  create(team) { return new GhostView(this.asset, team) }
  dispose() { this.asset?.dispose() }
}
