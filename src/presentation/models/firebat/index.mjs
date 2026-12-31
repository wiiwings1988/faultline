import { Group, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { SuitAsset } from './asset.mjs'
import { FieldSuit } from './field-suit.mjs'
import { ForefootAsset } from './forefoot.mjs'
import { prepareDeathSurface } from './death-surface.mjs'
import { Fall } from './fall.mjs'
import { VolumeAsset } from '../../effects/volume-asset.mjs'
import { Exhaust, UNITS_PER_METRE } from './exhaust.mjs'

const up = new Vector3(0,1,0)
const yieldPaintFrame = () =>
  typeof requestAnimationFrame === 'function'
    ? new Promise(resolve => requestAnimationFrame(() => resolve()))
    : Promise.resolve()

class FirebatView {
  root = new Group()
  // A broad contact decal bridges the gap between the two moving boots.
  contactDecal = false
  #drift = new Vector3()
  #suit
  #exhaust

  constructor(asset,volume,team,forefeet) {
    const tint = team === 0 ? 0x1265ff : 0xff3419
    const local = new Group()
    local.scale.setScalar(UNITS_PER_METRE)
    this.root.name = 'firebat.07'
    this.root.add(local)
    this.#suit = new FieldSuit(asset,tint,forefeet)
    local.add(this.#suit.mesh)
    this.#exhaust = new Exhaust(volume,this.#suit.rig,tint,local)
  }

  get ventTail() { return this.#exhaust.ventTail }

  healingPoint(out) {
    // The detached Chassis pivot is at the belt. Aim between the pauldrons.
    out.set(0,.63,0).applyMatrix4(this.#suit.pose.chest.matrixWorld)
    return this.#suit.mesh.localToWorld(out)
  }

  /** @param {import('../../../domain/shared.ts').Entity} entity @param {number} timeSeconds
   * @param {(x:number,z:number)=>{x:number,z:number,gust:number}|undefined} [windAt]
   * @param {boolean} [_hasShield] @param {boolean} [inView] */
  update(entity,timeSeconds,windAt,_hasShield,inView=true) {
    const age = this.#suit.update(entity,timeSeconds,inView)
    // Both outlets share one world-space gust. Only the smoke uses this
    // displacement in suit-local metres, with a soft cap for blast pulses.
    const sampling = entity.firebat.mode==='vent' || this.#exhaust.drifting
    const wind = sampling ? windAt?.(entity.x,entity.y) : undefined
    this.#drift.set(0,0,0)
    if(wind?.gust>0) {
      const distance = 3.55*(1-Math.exp(-wind.gust))
      this.#drift.set(wind.x,0,wind.z).applyAxisAngle(up,-this.root.rotation.y).multiplyScalar(distance)
    }
    this.#exhaust.update(entity,timeSeconds,age,this.#drift,wind)
  }

  fall(event,time,style) {
    this.#suit.prepareFall()
    return new Fall(this.#suit,this.#exhaust,event,time,style)
  }

  dispose() {
    this.#exhaust.dispose()
    this.#suit.dispose()
    this.root.removeFromParent()
    this.root.clear()
  }
}

// Geometry, textures and palette are owned here. A unit owns only its pose,
// attachment transforms and effect uniforms. Release views before the factory.
export class FirebatFactory {
  #asset
  #forefeet
  #volume
  #loadJob

  constructor(volume) {
    this.#volume=volume
    this.ownsVolume=!volume
  }

  get maps() { return this.#asset?.maps }

  async load() {
    if (this.#asset) return
    this.#loadJob ??= (async () => {
      const {default:bytes} = await import('../packs/firebat-07-low-glb.ts')
      const ab = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer : bytes.slice().buffer
      const gltf = await new GLTFLoader().parseAsync(ab,'')
      await yieldPaintFrame()
      const asset = new SuitAsset(gltf)
      await yieldPaintFrame()
      const bones=[]
      asset.rig.traverse(b=>{if(b!==asset.rig)bones.push(b)})
      const forefeet = new ForefootAsset(asset.geometry,bones)
      await yieldPaintFrame()
      asset.rig.updateMatrixWorld(true)
      prepareDeathSurface(asset.geometry,bones)
      this.#volume ??= new VolumeAsset()
      this.#forefeet = forefeet
      this.#asset = asset
    })()
    await this.#loadJob
  }

  create(kind,team) {
    if (kind !== 'firebat' || !this.#asset) throw new Error('FirebatFactory requires a loaded firebat asset')
    return new FirebatView(this.#asset,this.#volume,team,this.#forefeet)
  }

  dispose() {
    this.#forefeet?.dispose()
    this.#forefeet = null
    this.#asset?.dispose()
    if(this.ownsVolume) this.#volume?.dispose()
    this.#asset = null
    if(this.ownsVolume) this.#volume = null
  }
}
